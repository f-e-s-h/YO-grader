/**
 * The "Arvioi YO Graderilla" button and result card, placed under an open HVP block.
 * Lives in a Shadow DOM so Valkolakki's styles and themes don't leak in or out.
 * Formulas are rendered with KaTeX as MathML, which needs no web fonts.
 */
import katex from 'katex';
import { parseLatexSegments } from '../../src/utils/latexSegments';
import type { RevisionGradingResult, RevisionCriterionItem } from '../../src/types';

export type UiLanguage = 'fi' | 'en';

const TEXT = {
  fi: {
    grade: 'Arvioi YO Graderilla',
    regrade: 'Arvioi uudelleen',
    brand: 'YO Grader',
    points: 'p.',
    criteria: 'Pisteytys HVP:n mukaan',
    correct: 'Oikein',
    lost: 'Pistemenetykset',
    approach: 'Mallivastauksen idea',
    alternatives: 'Muut hyväksytyt tavat',
    notes: 'Huomiot',
    confidence: { High: 'varma arvio', Medium: 'kohtalaisen varma arvio', Low: 'epävarma arvio' },
    stale: 'Vastausta on muutettu tämän arvion jälkeen.',
    elapsed: (s: number) => `${s} s`,
  },
  en: {
    grade: 'Grade with YO Grader',
    regrade: 'Grade again',
    brand: 'YO Grader',
    points: 'p.',
    criteria: 'Scoring by the HVP',
    correct: 'Correct',
    lost: 'Points lost',
    approach: 'Model approach',
    alternatives: 'Other accepted methods',
    notes: 'Notes',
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
.spinner { display: inline-block; width: 12px; height: 12px; border: 2px solid #c7d2fe; border-top-color: #1e40af; border-radius: 50%; animation: spin .8s linear infinite; vertical-align: -2px; margin-right: 6px; }
@keyframes spin { to { transform: rotate(360deg); } }
.score { font-size: 20px; font-weight: 700; color: #111827; }
.score small { font-size: 13px; font-weight: 500; color: #6b7280; margin-left: 6px; }
.stale { font-size: 12px; color: #92400e; background: #fef3c7; border-radius: 4px; padding: 2px 6px; }
h4 { margin: 12px 0 4px; font-size: 13px; text-transform: uppercase; letter-spacing: .03em; color: #4b5563; }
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

function formatPoints(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ',');
}

export interface PanelHandle {
  host: HTMLElement;
  setLanguage(language: UiLanguage): void;
  showIdle(): void;
  showLoading(stage: string, elapsedSeconds?: number): void;
  showError(message: string): void;
  showResult(result: RevisionGradingResult, options?: { stale?: boolean }): void;
}

export function createPanel(onGrade: () => void, initialLanguage: UiLanguage = 'fi'): PanelHandle {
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
  button.addEventListener('click', () => onGrade());
  const brand = document.createElement('span');
  brand.className = 'brand';
  row.append(button, brand);

  const status = document.createElement('div');
  status.className = 'status';
  status.setAttribute('aria-live', 'polite');
  const result = document.createElement('div');

  card.append(row, status, result);
  shadow.append(style, card);

  const t = () => TEXT[language];
  let hasResult = false;

  const setButton = (busy: boolean) => {
    button.disabled = busy;
    button.textContent = hasResult ? t().regrade : t().grade;
    button.classList.toggle('secondary', hasResult);
    brand.textContent = t().brand;
  };

  const handle: PanelHandle = {
    host,
    setLanguage(next) {
      language = next;
      setButton(button.disabled);
    },
    showIdle() {
      status.textContent = '';
      status.className = 'status';
      setButton(false);
    },
    showLoading(stage, elapsedSeconds) {
      status.className = 'status';
      status.replaceChildren();
      const spinner = document.createElement('span');
      spinner.className = 'spinner';
      status.append(spinner, document.createTextNode(elapsedSeconds ? `${stage} (${t().elapsed(elapsedSeconds)})` : stage));
      setButton(true);
    },
    showError(message) {
      status.className = 'status error';
      status.textContent = message;
      setButton(false);
    },
    showResult(revision, options = {}) {
      hasResult = true;
      status.textContent = '';
      status.className = 'status';
      result.replaceChildren(renderResult(revision, t(), options.stale === true));
      setButton(false);
    },
  };
  handle.showIdle();
  return handle;
}

function section(title: string, body: HTMLElement): DocumentFragment {
  const fragment = document.createDocumentFragment();
  const h = document.createElement('h4');
  h.textContent = title;
  fragment.append(h, body);
  return fragment;
}

function renderCriteria(items: RevisionCriterionItem[], points: string): HTMLElement {
  const list = document.createElement('ul');
  list.className = 'criteria';
  for (const item of items) {
    const li = document.createElement('li');
    const mark = document.createElement('span');
    const status = item.status === 'passed' || item.status === 'partial' || item.status === 'missed' ? item.status : 'missed';
    mark.className = `mark ${status}`;
    mark.textContent = status === 'passed' ? '✔' : status === 'partial' ? '½' : '✘';
    mark.setAttribute('aria-label', status);
    const pts = document.createElement('span');
    pts.className = 'pts';
    pts.textContent = `${formatPoints(Number(item.pointsEarned) || 0)} / ${formatPoints(Number(item.pointsAllocated) || 0)} ${points}`;
    li.append(mark, richText(item.criterion, 'criterion'), pts);
    if (item.feedback) li.append(richText(item.feedback, 'feedback'));
    list.append(li);
  }
  return list;
}

function renderResult(revision: RevisionGradingResult, t: (typeof TEXT)[UiLanguage], stale: boolean): HTMLElement {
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
  if (task.criteriaChecklist?.length) wrap.append(section(t.criteria, renderCriteria(task.criteriaChecklist, t.points)));
  if (task.whatIsCorrect) wrap.append(section(t.correct, richText(task.whatIsCorrect)));
  if (task.score < task.maxScore && task.pointsLostExplanation) wrap.append(section(t.lost, richText(task.pointsLostExplanation)));
  if (task.correctApproach) wrap.append(section(t.approach, richText(task.correctApproach)));
  if (task.alternativePaths) wrap.append(section(t.alternatives, richText(task.alternativePaths)));
  if (revision.confidenceNotes) wrap.append(section(t.notes, richText(revision.confidenceNotes)));
  return wrap;
}
