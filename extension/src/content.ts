/**
 * Content script for valkolakki.com (all frames). In the exam frame it watches for
 * "Hyvän vastauksen piirteet" blocks being opened and puts a YO Grader panel under
 * each open one whose task has a text answer, for math, physics and chemistry exams.
 *
 * It only reads the page: it never calls Valkolakki's API or changes answers.
 * Requests to the YO Grader server go through the background worker (see background.ts).
 */
import { SELECTORS, ExamInfo, ExtractedTask, detectExam, extractTask, isGradingInstructionOpen } from './extract';
import { createPanel, PanelHandle } from './panel';
import type { RevisionGradingResult } from '@contract/types';
import type { ApiRequest, ApiResponse, ExtensionMessage, Settings } from './messages';
import { DEFAULT_SETTINGS } from './messages';

const POLL_INTERVAL_MS = 2500; // same cadence as the app's own job polling
const POLL_TIMEOUT_MS = 4 * 60 * 1000;
const MAX_IMAGES = 8;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const MESSAGES = {
  fi: {
    collecting: 'Kerätään vastausta…',
    grading: 'Arvioidaan HVP:n perusteella…',
    noHvp: 'Avaa ensin tehtävän hyvän vastauksen piirteet.',
    empty: 'Vastaus on tyhjä: ei arvioitavaa.',
    timeout: 'Arviointi kesti liian kauan. Yritä uudelleen.',
    serverDown: (url: string) =>
      `YO Grader -palvelin ei vastaa osoitteessa ${url}.\nKäynnistä se YO Grader -kansiossa komennolla: npm run dev\n(Osoitteen voi vaihtaa laajennuksen asetuksista.)`,
  },
  en: {
    collecting: 'Collecting the answer…',
    grading: 'Grading against the HVP…',
    noHvp: "Open the task's HVP (hyvän vastauksen piirteet) first.",
    empty: 'The answer is empty: nothing to grade.',
    timeout: 'Grading took too long. Try again.',
    serverDown: (url: string) =>
      `The YO Grader server is not responding at ${url}.\nStart it in the YO Grader folder with: npm run dev\n(The address can be changed in the extension options.)`,
  },
} as const;

const panels = new Map<Element, PanelHandle>();
let settings: Settings = { ...DEFAULT_SETTINGS };

function send<T>(message: ExtensionMessage): Promise<T> {
  return chrome.runtime.sendMessage<T>(message);
}

function api(request: ApiRequest): Promise<ApiResponse> {
  return send<ApiResponse>({ type: 'api', request });
}

/** FNV-1a: a short, stable fingerprint of the graded input, for the result cache. */
function fingerprint(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16);
}

function cacheKeys(exam: ExamInfo, task: ExtractedTask) {
  const base = `${exam.examKey || location.href}|${task.questionId}`;
  const input = fingerprint(`${task.answerText}\n${task.imageSrcs.join('\n')}\n${task.hvpVersion}\n${task.hvpText}`);
  return { latest: `latest|${base}`, exact: `${base}|${input}` };
}

async function blobToBase64(blob: Blob): Promise<string> {
  const dataUrl: string = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  return dataUrl.slice(dataUrl.indexOf(',') + 1);
}

/** Pasted screenshots are same-origin (/ktp/authorized/screenshot/...), so the session cookie applies. */
async function loadImages(srcs: string[]) {
  const images: { mimeType: string; dataBase64: string }[] = [];
  for (const src of srcs.slice(0, MAX_IMAGES)) {
    try {
      const response = await fetch(new URL(src, location.href), { credentials: 'include' });
      if (!response.ok) continue;
      const blob = await response.blob();
      const mimeType = blob.type.split(';')[0];
      if (!/^image\/(png|jpeg|webp|gif)$/.test(mimeType) || blob.size > MAX_IMAGE_BYTES) continue;
      images.push({ mimeType, dataBase64: await blobToBase64(blob) });
    } catch {
      // A screenshot that can't be read is left out; the text says "[kuva N]" where it was.
    }
  }
  return images;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function grade(gradingInstruction: Element, panel: PanelHandle) {
  const text = MESSAGES[settings.language];
  const exam = detectExam(document, location.href);
  const task = extractTask(gradingInstruction);
  if (!exam.subject || !task) return;
  if (!task.hvpText) return panel.showError(text.noHvp);
  if (!task.answerText.trim() && task.imageSrcs.length === 0) return panel.showError(text.empty);

  panel.showLoading(text.collecting);
  const answerImages = await loadImages(task.imageSrcs);

  const start = await api({
    method: 'POST',
    path: '/api/grade-answer',
    body: {
      source: 'valkolakki',
      subject: exam.subject,
      mathLevel: exam.mathLevel,
      language: settings.language,
      examKey: exam.examKey,
      examTitle: exam.examTitle,
      questionId: task.questionId,
      questionText: task.questionText,
      maxScore: task.maxScore,
      answerText: task.answerText,
      answerImages,
      hvpText: task.hvpText,
      hvpVersion: task.hvpVersion,
    },
  });
  if (start.networkError) return panel.showError(text.serverDown(start.serverUrl));
  if (!start.ok || !start.json?.jobId) return panel.showError(start.json?.error || `HTTP ${start.status}`);

  const startedAt = Date.now();
  while (Date.now() - startedAt < POLL_TIMEOUT_MS) {
    await sleep(POLL_INTERVAL_MS);
    const status = await api({
      method: 'GET',
      path: `/api/grade-answer/status/${encodeURIComponent(start.json.jobId)}`,
    });
    if (status.networkError) return panel.showError(text.serverDown(status.serverUrl));
    const job = status.json || {};
    if (job.status === 'completed' && job.revision) {
      const revision = job.revision as RevisionGradingResult;
      const keys = cacheKeys(exam, task);
      await send({ type: 'cache-set', key: keys.exact, value: revision });
      await send({ type: 'cache-set', key: keys.latest, value: revision });
      return panel.showResult(revision);
    }
    if (job.status === 'failed' || !status.ok) return panel.showError(job.error || `HTTP ${status.status}`);
    panel.showLoading(text.grading, job.elapsedSeconds);
  }
  panel.showError(text.timeout);
}

/** Shows the last grade for this task again when its HVP is reopened (marked if the answer changed). */
async function restoreCachedResult(gradingInstruction: Element, panel: PanelHandle) {
  const exam = detectExam(document, location.href);
  const task = extractTask(gradingInstruction);
  if (!task) return;
  const keys = cacheKeys(exam, task);
  const exact = await send<RevisionGradingResult | null>({ type: 'cache-get', key: keys.exact });
  if (exact) return panel.showResult(exact);
  const latest = await send<RevisionGradingResult | null>({ type: 'cache-get', key: keys.latest });
  if (latest) panel.showResult(latest, { stale: true });
}

function attach(gradingInstruction: Element) {
  let panel: PanelHandle;
  const onGrade = () => {
    grade(gradingInstruction, panel).catch((err) => panel.showError(String(err?.message || err)));
  };
  panel = createPanel(onGrade, settings.language);
  gradingInstruction.after(panel.host);
  panels.set(gradingInstruction, panel);
  restoreCachedResult(gradingInstruction, panel).catch(() => {});
}

function scan() {
  const gradingInstructions = document.querySelectorAll(SELECTORS.gradingInstruction);
  if (gradingInstructions.length === 0 && panels.size === 0) return;

  const exam = detectExam(document, location.href);
  for (const gi of gradingInstructions) {
    const panel = panels.get(gi);
    const open = exam.subject !== null && isGradingInstructionOpen(gi) && extractTask(gi) !== null;
    if (open && (!panel || !panel.host.isConnected)) {
      panel?.host.remove();
      attach(gi);
    } else if (!open && panel) {
      panel.host.remove();
      panels.delete(gi);
    }
  }
  // Drop panels whose HVP block React removed from the page.
  for (const [gi, panel] of panels) {
    if (!gi.isConnected) {
      panel.host.remove();
      panels.delete(gi);
    }
  }
}

let scheduled = false;
function scheduleScan() {
  if (scheduled) return;
  scheduled = true;
  setTimeout(() => {
    scheduled = false;
    scan();
  }, 150);
}

async function main() {
  settings = { ...DEFAULT_SETTINGS, ...(await chrome.storage.sync.get(DEFAULT_SETTINGS)) } as Settings;
  new MutationObserver(scheduleScan).observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class'],
  });
  scan();
}

main().catch((err) => console.warn('[YO Grader] content script failed to start', err));
