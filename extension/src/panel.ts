/**
 * The "Arvioi YO Graderilla" button and result card, placed under an open HVP block.
 * Lives in a Shadow DOM so Valkolakki's styles and themes don't leak in or out.
 * Formulas are rendered with KaTeX as MathML, which needs no web fonts.
 */
import katex from 'katex';
import { parseRichText, type RichBlock, type RichInline } from '@domain/richText';
import { CRITERION_SYMBOL, criterionStatus, formatPoints } from '@domain/grades';
import type { GraderInfo, RevisionGradingResult, RevisionCriterionItem } from '@contract/types';

export type UiLanguage = 'fi' | 'en';

/** Text the panel shows: either fixed (e.g. a server error) or one string per language, so it can switch live. */
export type Localized = string | Readonly<Record<UiLanguage, string>>;

export function localize(text: Localized, language: UiLanguage): string {
  return typeof text === 'string' ? text : text[language];
}

const TEXT = {
  fi: {
    grade: 'Arvioi YO Graderilla',
    regrade: 'Arvioi uudelleen',
    cancel: 'Peruuta',
    brand: 'YO Grader',
    points: 'p.',
    criteria: 'Pisteytys HVP:n mukaan',
    correct: 'Oikein',
    lost: 'Pistemenetykset',
    approach: 'Mallivastauksen idea',
    alternatives: 'Muut hyväksytyt tavat',
    notes: 'Huomiot',
    marks: { passed: 'täytetty', partial: 'osittain', missed: 'puuttuu' },
    confidence: { High: 'varma arvio', Medium: 'kohtalaisen varma arvio', Low: 'epävarma arvio' },
    stale: 'Vastausta on muutettu tämän arvion jälkeen.',
    elapsed: (s: number) => `${s} s`,
    openInApp: 'Avaa YO Graderissa ↗',
    gradedBy: 'Arvioija',
    report: 'Ilmoita ongelmasta',
    reportLabel: 'Mikä meni pieleen?',
    reportPlaceholder: 'Esim. tehtävä on 12 p., mutta arvio antoi 4 / 4.',
    reportSend: 'Tallenna ja kopioi',
    reportSending: 'Tallennetaan…',
    reportCancel: 'Sulje',
    reportSaved: (file: string) => `Tallennettu tiedostoon ${file} ja kopioitu. Liitä se Claudelle.`,
    reportSavedNotCopied: (file: string) =>
      `Tallennettu tiedostoon ${file}. Kopiointi ei onnistunut: kopioi raportti YO Graderista (Kopioi vianetsintätiedot).`,
  },
  en: {
    grade: 'Grade with YO Grader',
    regrade: 'Grade again',
    cancel: 'Cancel',
    brand: 'YO Grader',
    points: 'p.',
    criteria: 'Scoring by the HVP',
    correct: 'Correct',
    lost: 'Points lost',
    approach: 'Model approach',
    alternatives: 'Other accepted methods',
    notes: 'Notes',
    marks: { passed: 'met', partial: 'partly met', missed: 'missed' },
    confidence: { High: 'high confidence', Medium: 'medium confidence', Low: 'low confidence' },
    stale: 'The answer has changed since this grade.',
    elapsed: (s: number) => `${s} s`,
    openInApp: 'Open in YO Grader ↗',
    gradedBy: 'Graded by',
    report: 'Report a problem',
    reportLabel: 'What went wrong?',
    reportPlaceholder: 'E.g. the task is 12 p. but the grade says 4 / 4.',
    reportSend: 'Save and copy',
    reportSending: 'Saving…',
    reportCancel: 'Close',
    reportSaved: (file: string) => `Saved to ${file} and copied. Paste it to Claude.`,
    reportSavedNotCopied: (file: string) =>
      `Saved to ${file}. Copying failed: copy the report in YO Grader (Copy debug info).`,
  },
} as const;

const STYLES = `
:host { all: initial; display: block; margin: 8px 0 16px; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #1f2937; }
.card { border: 1px solid #c7d2fe; border-radius: 8px; background: #f8faff; padding: 10px 12px; font-size: 14px; line-height: 1.5; }
.row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.brand { font-size: 12px; color: #6b7280; margin-left: auto; }
button { font: inherit; font-weight: 600; border-radius: 6px; padding: 6px 12px; cursor: pointer; border: 1px solid #1e40af; background: #1e40af; color: #fff; }
button.secondary { background: #fff; color: #1e40af; }
button:disabled { opacity: .6; cursor: progress; }
button:focus-visible { outline: 2px solid #f59e0b; outline-offset: 2px; }
.status { margin-top: 8px; font-size: 13px; color: #374151; }
.status.error { color: #b91c1c; white-space: pre-wrap; }
.status.note { color: #92400e; white-space: pre-wrap; }
button[hidden] { display: none; }
.spinner { display: inline-block; width: 12px; height: 12px; border: 2px solid #c7d2fe; border-top-color: #1e40af; border-radius: 50%; animation: spin .8s linear infinite; vertical-align: -2px; margin-right: 6px; }
@keyframes spin { to { transform: rotate(360deg); } }
.score { font-size: 20px; font-weight: 700; color: #111827; }
.score small { font-size: 13px; font-weight: 500; color: #6b7280; margin-left: 6px; }
.stale { font-size: 12px; color: #92400e; background: #fef3c7; border-radius: 4px; padding: 2px 6px; }
details { margin-top: 10px; }
details > .body { margin-top: 4px; }
summary { cursor: pointer; font-size: 13px; font-weight: 600; text-transform: uppercase; letter-spacing: .03em; color: #4b5563; border-radius: 4px; padding: 2px 0; list-style-position: inside; }
summary:hover { color: #1e40af; }
summary:focus-visible { outline: 2px solid #f59e0b; outline-offset: 2px; }
ul.criteria { list-style: none; margin: 0; padding: 0; }
ul.criteria li { display: grid; grid-template-columns: 22px 1fr auto; gap: 6px; padding: 4px 0; border-top: 1px solid #e5e7eb; }
ul.criteria li:first-child { border-top: 0; }
.mark { font-weight: 700; text-align: center; }
.mark.passed { color: #15803d; } .mark.partial { color: #b45309; } .mark.missed { color: #b91c1c; }
.pts { font-variant-numeric: tabular-nums; white-space: nowrap; color: #374151; }
.feedback { grid-column: 2 / 4; font-size: 13px; color: #4b5563; }
.rich p { margin: 0 0 6px; }
.rich p:last-child, .rich li > p { margin-bottom: 0; }
.rich ul, .rich ol { margin: 2px 0 6px; padding-left: 22px; }
.rich ul:last-child, .rich ol:last-child { margin-bottom: 0; }
.rich li { margin: 2px 0; }
.footer { margin-top: 10px; padding-top: 6px; border-top: 1px solid #e5e7eb; font-size: 12px; color: #6b7280; }
.footer .grader { font-variant-numeric: tabular-nums; }
a.open-app { margin-left: auto; color: #1e40af; font-weight: 600; text-decoration: none; border-radius: 4px; }
a.open-app:hover { text-decoration: underline; }
a.open-app:focus-visible { outline: 2px solid #f59e0b; outline-offset: 2px; }
.report { margin-top: 8px; font-size: 12px; }
.report[hidden], .report-box[hidden] { display: none; }
button.link { background: none; border: 0; padding: 0; color: #92400e; font-weight: 600; font-size: 12px; }
button.link:hover { text-decoration: underline; }
.report-box { margin-top: 6px; display: grid; gap: 6px; }
.report-box label { font-weight: 600; color: #374151; }
.report-box textarea { font: inherit; font-size: 13px; padding: 6px; border: 1px solid #d1d5db; border-radius: 6px; resize: vertical; min-height: 56px; }
.report-box .row button { font-size: 12px; padding: 4px 10px; }
.report-msg { color: #15803d; white-space: pre-wrap; }
.report-msg.error { color: #b91c1c; }
.math-display { display: block; overflow-x: auto; margin: 4px 0; text-align: center; }
math { font-size: 1.05em; }
`;

function renderMath(tex: string, displayMode: boolean): HTMLElement {
  const span = document.createElement('span');
  span.className = displayMode ? 'math-display' : 'math-inline';
  try {
    // KaTeX escapes its input; MathML output renders natively in Chrome and Firefox.
    span.innerHTML = katex.renderToString(tex, { displayMode, throwOnError: false, output: 'mathml', strict: false });
  } catch {
    span.textContent = tex;
  }
  return span;
}

function renderInline(nodes: RichInline[], parent: HTMLElement) {
  for (const node of nodes) {
    if (node.type === 'text') parent.append(document.createTextNode(node.text));
    else if (node.type === 'break') parent.append(document.createElement('br'));
    else if (node.type === 'inline-math') parent.append(renderMath(node.tex, false));
    else {
      const el = document.createElement(node.type === 'bold' ? 'strong' : 'em');
      renderInline(node.children, el);
      parent.append(el);
    }
  }
}

function renderBlocks(blocks: RichBlock[], parent: HTMLElement) {
  for (const block of blocks) {
    if (block.type === 'display-math') parent.append(renderMath(block.tex, true));
    else if (block.type === 'paragraph') {
      const p = document.createElement('p');
      renderInline(block.children, p);
      parent.append(p);
    } else {
      const list = document.createElement(block.ordered ? 'ol' : 'ul');
      if (block.ordered && block.start !== 1) (list as HTMLOListElement).start = block.start;
      for (const item of block.items) {
        const li = document.createElement('li');
        renderBlocks(item.blocks, li);
        list.append(li);
      }
      parent.append(list);
    }
  }
}

/**
 * Model feedback as rich text (T6): bold, italics, lists, paragraphs and $...$ / $$...$$ math, parsed by
 * `parseRichText` and built with DOM APIs. Text always goes in as text nodes; only KaTeX's own output is HTML.
 */
export function richText(text: string | undefined, className = 'text'): HTMLElement {
  const el = document.createElement('div');
  el.className = `${className} rich`;
  renderBlocks(parseRichText(text || ''), el);
  return el;
}

/** `<serverUrl>/#/answers/<id>` (T8), or null when the address isn't an http(s) URL. */
export function appAnswerUrl(serverUrl: string, revisionId: string): string | null {
  try {
    const url = new URL(serverUrl);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return `${url.origin}${url.pathname.replace(/\/+$/, '')}/#/answers/${encodeURIComponent(revisionId)}`;
  } catch {
    return null;
  }
}

/** "DeepSeek · deepseek-v4-pro · 23 s" (T3); the duration is left out when it isn't a number. */
export function graderLine(grader: GraderInfo): string {
  const parts = [grader.provider, grader.model].filter((part) => typeof part === 'string' && part.trim());
  const ms = Number(grader.durationMs);
  if (Number.isFinite(ms) && ms > 0) parts.push(`${Math.max(1, Math.round(ms / 1000))} s`);
  return parts.join(' · ');
}

/** What the panel sends when the student reports a problem: their note, and the grade or error it is about. */
export interface ReportInput {
  note: string;
  revisionId?: string;
  /** The error the panel shows, when grading failed. */
  error?: string;
}

/** The server's answer to a report: the saved text (to copy) and its file, or why saving failed. */
export type ReportOutcome = { ok: true; reportText: string; file: string } | { ok: false; error: Localized };

export type ReportHandler = (input: ReportInput) => Promise<ReportOutcome>;

/** Copies text from the page: the Clipboard API, else a hidden textarea inside the panel. False when both fail. */
async function copyText(text: string, root: ShadowRoot): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the textarea.
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    root.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

export interface PanelHandle {
  host: HTMLElement;
  setLanguage(language: UiLanguage): void;
  showIdle(): void;
  /** Busy state with a spinner; shows a Cancel button when the panel was given onCancel. */
  showLoading(stage: Localized, elapsedSeconds?: number): void;
  /** Idle state with a neutral note (e.g. after Cancel). */
  showNote(message: Localized): void;
  showError(message: Localized): void;
  showResult(result: RevisionGradingResult, options?: { stale?: boolean }): void;
  /** The YO Grader address the "Open in YO Grader" link (T8) points to. */
  setServerUrl(serverUrl: string): void;
}

/** Result sections; criteria are open by default, the rest collapsed (X1). */
type SectionKey = 'criteria' | 'correct' | 'lost' | 'approach' | 'alternatives' | 'notes';
const OPEN_BY_DEFAULT: ReadonlySet<SectionKey> = new Set(['criteria']);

type StatusState =
  | { kind: 'none' }
  | { kind: 'loading'; stage: Localized; elapsedSeconds?: number }
  | { kind: 'note' | 'error'; message: Localized };

export function createPanel(
  onGrade: () => void,
  initialLanguage: UiLanguage = 'fi',
  onCancel?: () => void,
  initialServerUrl = 'http://localhost:3000',
  onReport?: ReportHandler
): PanelHandle {
  let language: UiLanguage = initialLanguage;
  let serverUrl = initialServerUrl;
  const host = document.createElement('div');
  host.setAttribute('data-yo-grader', '');
  const shadow = host.attachShadow({ mode: 'open' });

  const style = document.createElement('style');
  style.textContent = STYLES;
  const card = document.createElement('div');
  card.className = 'card';

  const row = document.createElement('div');
  row.className = 'row';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'grade';
  button.addEventListener('click', () => onGrade());
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'cancel secondary';
  cancel.hidden = true;
  cancel.addEventListener('click', () => onCancel?.());
  const brand = document.createElement('span');
  brand.className = 'brand';
  row.append(button, cancel, brand);

  const status = document.createElement('div');
  status.className = 'status';
  status.setAttribute('aria-live', 'polite');
  const result = document.createElement('div');
  result.className = 'result';

  // Report a problem: a link under a result or an error, opening a note box. Lives outside `result` so a
  // re-render (language, server address) keeps what the student typed.
  const report = document.createElement('div');
  report.className = 'report';
  const reportToggle = document.createElement('button');
  reportToggle.type = 'button';
  reportToggle.className = 'link';
  const reportBox = document.createElement('div');
  reportBox.className = 'report-box';
  reportBox.hidden = true;
  const reportLabel = document.createElement('label');
  const reportNote = document.createElement('textarea');
  reportNote.maxLength = 5000;
  reportNote.id = 'yo-report-note';
  reportLabel.htmlFor = reportNote.id;
  const reportRow = document.createElement('div');
  reportRow.className = 'row';
  const reportSend = document.createElement('button');
  reportSend.type = 'button';
  reportSend.className = 'report-send';
  const reportClose = document.createElement('button');
  reportClose.type = 'button';
  reportClose.className = 'secondary';
  reportRow.append(reportSend, reportClose);
  const reportMsg = document.createElement('div');
  reportMsg.className = 'report-msg';
  reportMsg.setAttribute('aria-live', 'polite');
  reportBox.append(reportLabel, reportNote, reportRow, reportMsg);
  report.append(reportToggle, reportBox);

  card.append(row, status, result, report);
  shadow.append(style, card);

  const t = () => TEXT[language];
  let busy = false;
  let statusState: StatusState = { kind: 'none' };
  let shown: { revision: RevisionGradingResult; stale: boolean } | null = null;
  // Which sections the student opened or closed; kept when the language changes, reset for a new result.
  const openState = new Map<SectionKey, boolean>();

  const renderControls = () => {
    const hasResult = shown !== null;
    // Keep focus on the panel when Cancel disappears under the keyboard.
    const refocus = !busy && shadow.activeElement === cancel;
    button.disabled = busy;
    button.textContent = hasResult ? t().regrade : t().grade;
    button.classList.toggle('secondary', hasResult);
    cancel.textContent = t().cancel;
    cancel.hidden = !(busy && onCancel);
    brand.textContent = t().brand;
    if (refocus) button.focus();
  };

  const renderStatus = () => {
    const s = statusState;
    status.replaceChildren();
    status.className = s.kind === 'none' || s.kind === 'loading' ? 'status' : `status ${s.kind}`;
    if (s.kind === 'loading') {
      const spinner = document.createElement('span');
      spinner.className = 'spinner';
      const stage = localize(s.stage, language);
      status.append(
        spinner,
        document.createTextNode(s.elapsedSeconds ? `${stage} (${t().elapsed(s.elapsedSeconds)})` : stage)
      );
    } else if (s.kind !== 'none') {
      status.textContent = localize(s.message, language);
    }
  };

  const renderResultArea = () => {
    // Read the open state from the DOM (the toggle event comes later, so it could miss a fresh click).
    for (const details of result.querySelectorAll<HTMLDetailsElement>('details[data-section]'))
      openState.set(details.dataset.section as SectionKey, details.open);
    if (!shown) return result.replaceChildren();
    result.replaceChildren(renderResult(shown.revision, t(), shown.stale, openState, serverUrl));
  };

  type ReportState =
    | { kind: 'idle' }
    | { kind: 'sending' }
    | { kind: 'saved'; file: string; copied: boolean }
    | { kind: 'error'; message: Localized };
  let reportState: ReportState = { kind: 'idle' };

  const renderReport = () => {
    report.hidden = !onReport || busy || (!shown && statusState.kind !== 'error');
    reportToggle.textContent = t().report;
    reportToggle.setAttribute('aria-expanded', String(!reportBox.hidden));
    reportLabel.textContent = t().reportLabel;
    reportNote.placeholder = t().reportPlaceholder;
    reportSend.textContent = reportState.kind === 'sending' ? t().reportSending : t().reportSend;
    reportSend.disabled = reportState.kind === 'sending' || !reportNote.value.trim();
    reportClose.textContent = t().reportCancel;
    const r = reportState;
    reportMsg.className = r.kind === 'error' ? 'report-msg error' : 'report-msg';
    reportMsg.textContent =
      r.kind === 'saved'
        ? r.copied
          ? t().reportSaved(r.file)
          : t().reportSavedNotCopied(r.file)
        : r.kind === 'error'
          ? localize(r.message, language)
          : '';
  };

  reportToggle.addEventListener('click', () => {
    reportBox.hidden = !reportBox.hidden;
    renderReport();
    if (!reportBox.hidden) reportNote.focus();
  });
  reportClose.addEventListener('click', () => {
    reportBox.hidden = true;
    renderReport();
    reportToggle.focus();
  });
  reportNote.addEventListener('input', renderReport);
  reportSend.addEventListener('click', async () => {
    const note = reportNote.value.trim();
    if (!onReport || !note) return;
    reportState = { kind: 'sending' };
    renderReport();
    const outcome = await onReport({
      note,
      revisionId: shown?.revision.id,
      error: statusState.kind === 'error' ? localize(statusState.message, language) : undefined,
    });
    if (outcome.ok === false) {
      reportState = { kind: 'error', message: outcome.error };
    } else {
      const copied = await copyText(outcome.reportText, shadow);
      reportNote.value = '';
      reportState = { kind: 'saved', file: outcome.file, copied };
    }
    renderReport();
  });

  const setStatus = (next: StatusState, nextBusy: boolean) => {
    statusState = next;
    busy = nextBusy;
    renderStatus();
    renderControls();
    renderReport();
  };

  const handle: PanelHandle = {
    host,
    setLanguage(next) {
      if (next !== 'fi' && next !== 'en') return;
      language = next;
      renderControls();
      renderStatus();
      renderResultArea();
      renderReport();
    },
    showIdle() {
      setStatus({ kind: 'none' }, false);
    },
    showLoading(stage, elapsedSeconds) {
      setStatus({ kind: 'loading', stage, elapsedSeconds }, true);
    },
    showNote(message) {
      setStatus({ kind: 'note', message }, false);
    },
    showError(message) {
      setStatus({ kind: 'error', message }, false);
    },
    showResult(revision, options = {}) {
      shown = { revision, stale: options.stale === true };
      result.replaceChildren();
      openState.clear();
      renderResultArea();
      setStatus({ kind: 'none' }, false);
    },
    setServerUrl(next) {
      if (typeof next !== 'string' || next === serverUrl) return;
      serverUrl = next;
      renderResultArea();
    },
  };
  handle.showIdle();
  return handle;
}

/** A collapsible section: <details>/<summary> is keyboard accessible (Tab, Enter, Space) without extra code. */
function section(key: SectionKey, title: string, body: HTMLElement, openState: Map<SectionKey, boolean>): HTMLElement {
  const details = document.createElement('details');
  details.dataset.section = key;
  details.open = openState.get(key) ?? OPEN_BY_DEFAULT.has(key);
  const summary = document.createElement('summary');
  summary.textContent = title;
  body.classList.add('body');
  details.append(summary, body);
  return details;
}

function renderCriteria(items: RevisionCriterionItem[], t: (typeof TEXT)[UiLanguage]): HTMLElement {
  const list = document.createElement('ul');
  list.className = 'criteria';
  for (const item of items) {
    const li = document.createElement('li');
    const mark = document.createElement('span');
    const status = criterionStatus(item);
    mark.className = `mark ${status}`;
    mark.textContent = CRITERION_SYMBOL[status];
    mark.setAttribute('aria-label', t.marks[status] ?? status);
    const pts = document.createElement('span');
    pts.className = 'pts';
    pts.textContent = `${formatPoints(Number(item.pointsEarned) || 0)} / ${formatPoints(Number(item.pointsAllocated) || 0)} ${t.points}`;
    li.append(mark, richText(item.criterion, 'criterion'), pts);
    if (item.feedback) li.append(richText(item.feedback, 'feedback'));
    list.append(li);
  }
  return list;
}

function renderResult(
  revision: RevisionGradingResult,
  t: (typeof TEXT)[UiLanguage],
  stale: boolean,
  openState: Map<SectionKey, boolean>,
  serverUrl: string
): HTMLElement {
  const wrap = document.createElement('div');
  const task = revision.tasks[0];

  const header = document.createElement('div');
  header.className = 'row';
  header.style.marginTop = '10px';
  const score = document.createElement('span');
  score.className = 'score';
  score.textContent = `${formatPoints(revision.totalScore)} / ${formatPoints(revision.maxScore)} ${t.points}`;
  const confidence = document.createElement('small');
  confidence.textContent = t.confidence[revision.confidence] || '';
  score.append(confidence);
  header.append(score);
  if (stale) {
    const badge = document.createElement('span');
    badge.className = 'stale';
    badge.textContent = t.stale;
    header.append(badge);
  }
  wrap.append(header);

  if (task) renderSections(wrap, task, revision, t, openState);

  const footer = renderFooter(revision, t, serverUrl);
  if (footer) wrap.append(footer);
  return wrap;
}

function renderSections(
  wrap: HTMLElement,
  task: RevisionGradingResult['tasks'][number],
  revision: RevisionGradingResult,
  t: (typeof TEXT)[UiLanguage],
  openState: Map<SectionKey, boolean>
) {
  if (task.criteriaChecklist?.length)
    wrap.append(section('criteria', t.criteria, renderCriteria(task.criteriaChecklist, t), openState));
  if (task.whatIsCorrect) wrap.append(section('correct', t.correct, richText(task.whatIsCorrect), openState));
  if (task.score < task.maxScore && task.pointsLostExplanation)
    wrap.append(section('lost', t.lost, richText(task.pointsLostExplanation), openState));
  if (task.correctApproach) wrap.append(section('approach', t.approach, richText(task.correctApproach), openState));
  if (task.alternativePaths)
    wrap.append(section('alternatives', t.alternatives, richText(task.alternativePaths), openState));
  if (revision.confidenceNotes) wrap.append(section('notes', t.notes, richText(revision.confidenceNotes), openState));
}

/** The model that graded (T3) and the link to this grade in the app (T8). */
function renderFooter(revision: RevisionGradingResult, t: (typeof TEXT)[UiLanguage], serverUrl: string) {
  const footer = document.createElement('div');
  footer.className = 'footer row';
  if (revision.grader) {
    const line = graderLine(revision.grader);
    if (line) {
      const grader = document.createElement('span');
      grader.className = 'grader';
      grader.textContent = `${t.gradedBy}: ${line}`;
      footer.append(grader);
    }
  }
  const href = revision.id ? appAnswerUrl(serverUrl, revision.id) : null;
  if (href) {
    const link = document.createElement('a');
    link.className = 'open-app';
    link.href = href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = t.openInApp;
    footer.append(link);
  }
  return footer.childElementCount > 0 ? footer : null;
}
