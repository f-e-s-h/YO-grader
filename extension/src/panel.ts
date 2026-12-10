/**
 * The "Arvioi YO Graderilla" button and result card, placed under an open HVP block.
 * Lives in a Shadow DOM so Valkolakki's styles and themes don't leak in or out.
 * Formulas are rendered with KaTeX as MathML, which needs no web fonts.
 */
import katex from 'katex';
import { parseLatexSegments } from '@domain/latexSegments';
import { CRITERION_SYMBOL, criterionStatus, formatPoints } from '@domain/grades';
import type { RevisionGradingResult, RevisionCriterionItem } from '@contract/types';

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
.text { white-space: pre-wrap; }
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

/** Text with $...$ / $$...$$ LaTeX, rendered as text nodes and MathML. */
export function richText(text: string | undefined, className = 'text'): HTMLElement {
  const el = document.createElement('div');
  el.className = className;
  for (const segment of parseLatexSegments(text || '')) {
    if (segment.type === 'text') el.append(document.createTextNode(segment.content));
    else el.append(renderMath(segment.content, segment.type === 'display-math'));
  }
  return el;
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
  onCancel?: () => void
): PanelHandle {
  let language: UiLanguage = initialLanguage;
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

  card.append(row, status, result);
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
    result.replaceChildren(renderResult(shown.revision, t(), shown.stale, openState));
  };

  const setStatus = (next: StatusState, nextBusy: boolean) => {
    statusState = next;
    busy = nextBusy;
    renderStatus();
    renderControls();
  };

  const handle: PanelHandle = {
    host,
    setLanguage(next) {
      if (next !== 'fi' && next !== 'en') return;
      language = next;
      renderControls();
      renderStatus();
      renderResultArea();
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
  openState: Map<SectionKey, boolean>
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

  if (!task) return wrap;
  if (task.criteriaChecklist?.length)
    wrap.append(section('criteria', t.criteria, renderCriteria(task.criteriaChecklist, t), openState));
  if (task.whatIsCorrect) wrap.append(section('correct', t.correct, richText(task.whatIsCorrect), openState));
  if (task.score < task.maxScore && task.pointsLostExplanation)
    wrap.append(section('lost', t.lost, richText(task.pointsLostExplanation), openState));
  if (task.correctApproach) wrap.append(section('approach', t.approach, richText(task.correctApproach), openState));
  if (task.alternativePaths)
    wrap.append(section('alternatives', t.alternatives, richText(task.alternativePaths), openState));
  if (revision.confidenceNotes) wrap.append(section('notes', t.notes, richText(revision.confidenceNotes), openState));
  return wrap;
}
