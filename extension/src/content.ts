/**
 * Content script for valkolakki.com (all frames). In the exam frame it watches for
 * "Hyvän vastauksen piirteet" blocks being opened and puts a YO Grader panel under
 * each open one whose task has a text answer, for math, physics and chemistry exams.
 *
 * It only reads the page: it never calls Valkolakki's API or changes answers.
 * Requests to the YO Grader server go through the background worker (see background.ts).
 */
import {
  SELECTORS,
  ExamInfo,
  ExtractedTask,
  detectExam,
  extractTask,
  hasAnswer,
  isGradingInstructionOpen,
} from './extract';
import { createPanel, Localized, PanelHandle, ReportHandler, UiLanguage } from './panel';
import { loadImages } from './images';
import { byTaskPath, isStale, revisionFromByTask, skippedImages } from './restore';
import { isOnDarkPage, readThemeColours } from './pageTheme';
import { lastInstallKind, startCommand } from './startHint';
import { createTaskIndexSender } from './taskIndex';
import { themePalette } from './valkolakkiTheme';
import { paletteFor } from '@domain/palettes';
import type { BugReportRequest, RevisionGradingResult } from '@contract/types';
import type { ApiRequest, ApiResponse, ExtensionMessage, Settings } from './messages';
import { DEFAULT_SETTINGS } from './messages';

const POLL_INTERVAL_MS = 2500; // same cadence as the app's own job polling
const POLL_TIMEOUT_MS = 4 * 60 * 1000;

const MESSAGES = {
  fi: {
    collecting: 'Kerätään vastausta…',
    grading: 'Arvioidaan HVP:n perusteella…',
    noHvp: 'Avaa ensin tehtävän hyvän vastauksen piirteet.',
    empty: 'Vastaus on tyhjä: ei arvioitavaa.',
    timeout: 'Arviointi kesti liian kauan. Yritä uudelleen.',
    cancelled: 'Arviointi peruttu.',
    queued: 'Jonossa: arvioidaan, kun edelliset tehtävät ovat valmiit.',
    cancelledAfterSend:
      'Arviointi peruttu. Palvelin voi silti saada arvion valmiiksi ja tallentaa sen YO Graderiin (Vastaukset-sivulle).',
    serverDown: (url: string, start: string) =>
      `YO Grader -palvelin ei vastaa osoitteessa ${url}.\nKäynnistä se YO Grader -kansiosta: ${start}\n(Osoitteen voi vaihtaa laajennuksen asetuksista.)`,
    unreadableEquations: (n: number) =>
      `Vastauksen kaavoja ei voitu lukea (lukematta: ${n}). Valkolakin sivu on ehkä muuttunut, joten vastausta ei lähetetty arvioitavaksi. Ilmoita ongelmasta alta.`,
    reloaded: 'YO Grader päivittyi. Lataa tämä sivu uudelleen (F5), niin voit arvioida taas.',
  },
  en: {
    collecting: 'Collecting the answer…',
    grading: 'Grading against the HVP…',
    noHvp: "Open the task's HVP (hyvän vastauksen piirteet) first.",
    empty: 'The answer is empty: nothing to grade.',
    timeout: 'Grading took too long. Try again.',
    cancelled: 'Grading cancelled.',
    queued: 'Waiting: graded once the tasks before it are done.',
    cancelledAfterSend:
      'Grading cancelled. The server may still finish this grade and save it in YO Grader (on the Answers page).',
    serverDown: (url: string, start: string) =>
      `The YO Grader server is not responding at ${url}.\nStart it from the YO Grader folder: ${start}\n(The address can be changed in the extension options.)`,
    unreadableEquations: (n: number) =>
      `Some equations in the answer couldn't be read (${n} unread). Valkolakki's page may have changed, so the answer wasn't sent for grading. Use Report a problem below.`,
    reloaded: 'YO Grader was updated. Reload this page (F5) to grade again.',
  },
} as const;

type MessageKey = Exclude<keyof (typeof MESSAGES)['fi'], 'serverDown' | 'unreadableEquations'>;

/** A message in both languages, so an open panel can switch language while it shows it. */
const msg = (key: MessageKey): Localized => ({ fi: MESSAGES.fi[key], en: MESSAGES.en[key] });
/** X4: with the start step for this install (or both, when the server hasn't told which it is). */
const serverDown = async (url: string): Promise<Localized> => {
  const kind = await lastInstallKind();
  return {
    fi: MESSAGES.fi.serverDown(url, startCommand(kind, 'fi')),
    en: MESSAGES.en.serverDown(url, startCommand(kind, 'en')),
  };
};
const unreadableEquations = (n: number): Localized => ({
  fi: MESSAGES.fi.unreadableEquations(n),
  en: MESSAGES.en.unreadableEquations(n),
});

const panels = new Map<Element, PanelHandle>();
/** The running grade of each panel, so Cancel (or a new grade) can stop its polling. */
const running = new WeakMap<PanelHandle, AbortController>();
/** The input (`cacheKeys().exact`) of the grade each panel shows, unless the answer had changed since. */
const shownInput = new WeakMap<PanelHandle, string>();
/** Starts a panel's grading, for `gradeAll`. */
const starters = new WeakMap<PanelHandle, () => Promise<'unreachable' | void>>();
/** X7: the HVP blocks still to be graded by "Grade all open tasks", in page order; null when it isn't running. */
let queue: Element[] | null = null;
let settings: Settings = { ...DEFAULT_SETTINGS };

function send<T>(message: ExtensionMessage): Promise<T> {
  return chrome.runtime.sendMessage<T>(message);
}

/** T11: true when the extension reloaded (an update) under this page, so this old content script is cut off. */
function isContextInvalidated(error: unknown): boolean {
  return /extension context invalidated/i.test(String((error as { message?: unknown })?.message ?? error));
}

async function api(request: ApiRequest): Promise<ApiResponse> {
  try {
    return await send<ApiResponse>({ type: 'api', request });
  } catch (error) {
    if (!isContextInvalidated(error)) throw error;
    return { ok: false, status: 0, json: {}, extensionReloaded: true, serverUrl: settings.serverUrl };
  }
}

const taskIndex = createTaskIndexSender(api);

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

/** Waits `ms`, or less if `signal` aborts first. */
function sleep(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    }
    signal.addEventListener('abort', done, { once: true });
  });
}

/**
 * Report a problem: the server appends the note and the grade's debug info to data/bug-reports.txt and returns the
 * text for the panel to copy. The page address and extension version go along, since the saved grade lacks them.
 */
const sendReport: ReportHandler = async ({ note, revisionId, error }) => {
  const body: BugReportRequest = {
    note,
    source: 'panel',
    ...(revisionId ? { revisionId } : {}),
    context: {
      pageUrl: location.href,
      extensionVersion: chrome.runtime.getManifest?.().version,
      uiLanguage: settings.language,
      ...(error ? { error } : {}),
    },
  };
  const res = await api({ method: 'POST', path: '/api/bug-report', body });
  if (res.extensionReloaded) return { ok: false, error: msg('reloaded') };
  if (res.networkError) return { ok: false, error: await serverDown(res.serverUrl) };
  if (!res.ok || !res.json?.success) return { ok: false, error: res.json?.error || `HTTP ${res.status}` };
  return { ok: true, reportText: String(res.json.reportText), file: String(res.json.file || 'data/bug-reports.txt') };
};

/** Resolves to 'unreachable' when no other answer can be graded now either: no server, or this script was cut off. */
async function grade(
  gradingInstruction: Element,
  panel: PanelHandle,
  signal: AbortSignal,
  onSent: () => void
): Promise<'unreachable' | void> {
  const language = settings.language;
  const exam = detectExam(document, location.href);
  const task = extractTask(gradingInstruction);
  if (!exam.subject || !task) return;
  if (!task.hvpText) return panel.showError(msg('noHvp'));
  // A grade without the equations would be wrong (and saved), so don't send a partial answer.
  if (task.unreadableEquations > 0) return panel.showError(unreadableEquations(task.unreadableEquations));
  if (!hasAnswer(task)) return panel.showError(msg('empty'));

  const showServerDown = async (url: string) => {
    const message = await serverDown(url);
    if (!signal.aborted) panel.showError(message);
    return 'unreachable' as const;
  };
  const showReloaded = () => {
    panel.showError(msg('reloaded'));
    return 'unreachable' as const;
  };

  panel.showLoading(msg('collecting'), undefined, task.maxScore);
  const { images: answerImages, skipped } = await loadImages(task.imageSrcs, signal);
  if (signal.aborted) return;

  onSent();
  // The request body is the frozen contract: don't change its shape.
  const start = await api({
    method: 'POST',
    path: '/api/grade-answer',
    body: {
      source: 'valkolakki',
      subject: exam.subject,
      mathLevel: exam.mathLevel,
      language,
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
  if (signal.aborted) return;
  if (start.extensionReloaded) return showReloaded();
  if (start.networkError) return showServerDown(start.serverUrl);
  if (!start.ok || !start.json?.jobId) return panel.showError(start.json?.error || `HTTP ${start.status}`);

  const startedAt = Date.now();
  while (Date.now() - startedAt < POLL_TIMEOUT_MS) {
    await sleep(POLL_INTERVAL_MS, signal);
    if (signal.aborted) return;
    const status = await api({
      method: 'GET',
      path: `/api/grade-answer/status/${encodeURIComponent(start.json.jobId)}`,
    });
    if (signal.aborted) return;
    if (status.extensionReloaded) return showReloaded();
    if (status.networkError) return showServerDown(status.serverUrl);
    const job = status.json || {};
    if (job.status === 'completed' && job.revision) {
      const revision = job.revision as RevisionGradingResult;
      const keys = cacheKeys(exam, task);
      await send({ type: 'cache-set', key: keys.exact, value: revision });
      await send({ type: 'cache-set', key: keys.latest, value: revision });
      if (signal.aborted) return;
      shownInput.set(panel, keys.exact);
      return panel.showResult(revision, { landing: 'signature', skippedImages: skipped });
    }
    if (job.status === 'failed' || !status.ok) return panel.showError(job.error || `HTTP ${status.status}`);
    panel.showLoading(msg('grading'), job.elapsedSeconds, task.maxScore);
  }
  panel.showError(msg('timeout'));
}

/**
 * Shows the last grade for this task again when its HVP is reopened (marked if the answer changed).
 * T5: when the session cache has none (e.g. after a browser restart), asks the server for the newest saved grade.
 */
async function restoreCachedResult(gradingInstruction: Element, panel: PanelHandle) {
  const exam = detectExam(document, location.href);
  const task = extractTask(gradingInstruction);
  if (!task) return;
  const keys = cacheKeys(exam, task);
  const exact = await send<RevisionGradingResult | null>({ type: 'cache-get', key: keys.exact });
  // A grade started meanwhile wins over the cached one.
  if (exact) {
    if (running.has(panel)) return;
    shownInput.set(panel, keys.exact);
    return panel.showResult(exact, { skippedImages: skippedImages(exact) });
  }
  const latest = await send<RevisionGradingResult | null>({ type: 'cache-get', key: keys.latest });
  if (latest)
    return running.has(panel) || panel.showResult(latest, { stale: true, skippedImages: skippedImages(latest) });

  if (!exam.examKey || !task.questionId) return;
  const response = await api({ method: 'GET', path: byTaskPath(exam.examKey, task.questionId) });
  // Not running, nothing saved, or an old server: just show the grade button, as before.
  const revision = response.ok ? revisionFromByTask(response.json) : null;
  if (!revision || running.has(panel)) return;
  const stale = isStale(revision, {
    answerText: task.answerText,
    imageCount: task.imageSrcs.length,
    hvpVersion: task.hvpVersion,
  });
  await send({ type: 'cache-set', key: keys.latest, value: revision });
  if (!stale) await send({ type: 'cache-set', key: keys.exact, value: revision });
  if (running.has(panel)) return;
  if (!stale) shownInput.set(panel, keys.exact);
  panel.showResult(revision, { stale, skippedImages: skippedImages(revision) });
}

/**
 * The panel's colours: those of the Valkolakki theme that is on. A page without one gets the colour picked in YO
 * Grader, light or dark like what is behind the panel.
 */
function applyLook(panel: PanelHandle, theme = themePalette(readThemeColours())) {
  const { look } = settings;
  panel.setPalette(theme ?? paletteFor(look, isOnDarkPage(panel.host.parentElement) ? look.dark : 'light'));
}

function applyLookToAll() {
  if (panels.size === 0) return;
  const theme = themePalette(readThemeColours());
  for (const panel of panels.values()) applyLook(panel, theme);
}

/** X7: whether a panel's task has an answer that the grade it shows, if any, wasn't made from. */
function needsGrade(gradingInstruction: Element, panel: PanelHandle, exam: ExamInfo): boolean {
  if (running.has(panel)) return false;
  const task = extractTask(gradingInstruction);
  if (!task?.hvpText || task.unreadableEquations > 0) return false;
  if (!hasAnswer(task)) return false;
  return shownInput.get(panel) !== cacheKeys(exam, task).exact;
}

/** The open HVPs with a panel, from the top of the page. */
const openPanels = () =>
  [...panels].sort(([a], [b]) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));

/** X7: the button is in the topmost panel, with the number of tasks it would grade. */
function offerGradeAll() {
  const open = openPanels();
  const exam = detectExam(document, location.href);
  const count = queue || open.length < 2 ? 0 : open.filter(([gi, panel]) => needsGrade(gi, panel, exam)).length;
  open.forEach(([, panel], i) => panel.setGradeAll(i === 0 ? count : 0));
}

/** Takes a task out of the queue: its waiting note goes, unless the student has started that one on their own. */
function unqueue(gi: Element) {
  const panel = panels.get(gi);
  if (panel && !running.has(panel)) panel.showIdle();
}

/** X7: takes back the waiting notes, so nothing more is graded. */
function clearQueue() {
  queue?.forEach(unqueue);
  queue = null;
}

/** X7: grades the open tasks that need it one after another. Cancel, or an unreachable server, ends it. */
async function gradeAll() {
  if (queue) return;
  const exam = detectExam(document, location.href);
  const waiting = openPanels().filter(([gi, panel]) => needsGrade(gi, panel, exam));
  const mine = (queue = waiting.map(([gi]) => gi));
  waiting.slice(1).forEach(([, panel]) => panel.showNote(msg('queued')));
  offerGradeAll();
  while (queue === mine && mine.length > 0) {
    const gi = mine.shift()!;
    const panel = panels.get(gi);
    // Its HVP was closed, or the student has graded it on their own or emptied the answer meanwhile.
    if (!panel || !needsGrade(gi, panel, exam)) {
      unqueue(gi);
      continue;
    }
    if ((await starters.get(panel)?.()) === 'unreachable') break;
  }
  if (queue === mine) clearQueue();
  offerGradeAll();
}

function attach(gradingInstruction: Element) {
  let panel: PanelHandle;
  // Set once the answer has been sent: from then on the server may finish the grade even if we stop waiting.
  let sent = false;
  const start = () => {
    running.get(panel)?.abort();
    const controller = new AbortController();
    running.set(panel, controller);
    sent = false;
    offerGradeAll();
    return grade(gradingInstruction, panel, controller.signal, () => (sent = true))
      .catch((err) => {
        if (!controller.signal.aborted) panel.showError(String(err?.message || err));
      })
      .finally(() => {
        if (running.get(panel) === controller) running.delete(panel);
        offerGradeAll();
      });
  };
  const onCancel = () => {
    const controller = running.get(panel);
    if (!controller) return;
    controller.abort();
    running.delete(panel);
    panel.showNote(msg(sent ? 'cancelledAfterSend' : 'cancelled'));
    clearQueue();
  };
  panel = createPanel(
    () => void start(),
    settings.language,
    onCancel,
    settings.serverUrl,
    sendReport,
    settings.motion,
    () => void gradeAll()
  );
  starters.set(panel, start);
  gradingInstruction.after(panel.host);
  applyLook(panel);
  panels.set(gradingInstruction, panel);
  restoreCachedResult(gradingInstruction, panel)
    .catch(() => {})
    .finally(offerGradeAll);
  taskIndex.retry();
}

function scan() {
  const gradingInstructions = document.querySelectorAll(SELECTORS.gradingInstruction);
  taskIndex.pageChanged(gradingInstructions.length);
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
  offerGradeAll();
}

let scheduled = false;
function scheduleScan() {
  if (scheduled) return;
  scheduled = true;
  setTimeout(() => {
    scheduled = false;
    scan();
    // Valkolakki switches its theme by replacing the text of a <style>, which only this observer sees.
    applyLookToAll();
  }, 150);
}

/** E1: a language or address change in Options, or a new look from the app (`appLook.ts`), reaches every open panel at once, without a reload. */
function onSettingsChanged(changes: Record<string, chrome.storage.StorageChange>, areaName: string) {
  if (areaName !== 'sync') return;
  if (changes.serverUrl && typeof changes.serverUrl.newValue === 'string') {
    settings.serverUrl = changes.serverUrl.newValue;
    for (const panel of panels.values()) panel.setServerUrl(settings.serverUrl);
  }
  if (changes.motion && typeof changes.motion.newValue === 'string') {
    settings.motion = changes.motion.newValue as Settings['motion'];
    for (const panel of panels.values()) panel.setMotion(settings.motion);
  }
  if (changes.look?.newValue && typeof changes.look.newValue === 'object') {
    settings.look = { ...DEFAULT_SETTINGS.look, ...(changes.look.newValue as Settings['look']) };
    applyLookToAll();
  }
  const language = changes.language?.newValue;
  if (language !== 'fi' && language !== 'en') return;
  settings.language = language as UiLanguage;
  for (const panel of panels.values()) panel.setLanguage(settings.language);
}

/**
 * X6: open panels follow a change of the page's look that adds or replaces no element, so `scheduleScan` doesn't run: an
 * attribute on <html> or <body>, or the system's light / dark. It can fade in, so the page is looked at once more.
 */
function watchPageTheme() {
  const timers: ReturnType<typeof setTimeout>[] = [];
  const update = () => {
    timers.splice(0).forEach(clearTimeout);
    if (panels.size > 0) timers.push(setTimeout(applyLookToAll, 50), setTimeout(applyLookToAll, 700));
  };
  const observer = new MutationObserver(update);
  for (const el of [document.documentElement, document.body]) if (el) observer.observe(el, { attributes: true });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', update);
}

let typing: ReturnType<typeof setTimeout> | undefined;

async function main() {
  chrome.storage.onChanged.addListener(onSettingsChanged);
  settings = { ...DEFAULT_SETTINGS, ...(await chrome.storage.sync.get(DEFAULT_SETTINGS)) } as Settings;
  new MutationObserver(scheduleScan).observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class'],
  });
  // Typing changes no element, so the scan above misses it.
  document.addEventListener('input', () => {
    clearTimeout(typing);
    typing = setTimeout(offerGradeAll, 300);
  });
  watchPageTheme();
  scan();
}

main().catch((err) => console.warn('[YO Grader] content script failed to start', err));
