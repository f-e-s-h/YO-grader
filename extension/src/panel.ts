/**
 * The "Arvioi YO Graderilla" button and result card, placed under an open HVP block.
 * Lives in a Shadow DOM so Valkolakki's styles and themes don't leak in or out. Looks like the YO Grader app
 * (Finlandica, graphite, point blocks); formulas are rendered with KaTeX as MathML, which needs no web fonts.
 */
import katex from 'katex';
import { parseRichText, type RichBlock, type RichInline } from '@domain/richText';
import { CRITERION_SYMBOL, criterionStatus, formatPoints } from '@domain/grades';
import { attemptHistory } from '@domain/attempts';
import { effectiveScore, isCorrected } from '@domain/correction';
import { errorClassLabel } from '@domain/errorClasses';
import { formatCost } from '@domain/costs';
import { criterionBlocks, gradePointBlocks, POINT_BLOCK_LIMIT, type PointBlock } from '@domain/pointBlocks';
import { DEFAULT_COLOUR, paletteFor, paletteVars, type Palette } from '@domain/palettes';
import type { GraderInfo, RevisionGradingResult, RevisionCriterionItem } from '@contract/types';
import { FONT_STACK, registerFont } from './font';
import { LANDING_TIMING, effectiveMotion, landing, landingMode, type LandingMode, type MotionLevel } from './landing';

export type { MotionLevel } from './landing';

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
    gradeAll: (n: number) => `Arvioi kaikki avoimet (${n})`,
    cancel: 'Peruuta',
    brand: 'YO Grader',
    points: 'p.',
    criteria: 'Pisteytys HVP:n mukaan',
    correct: 'Oikein',
    lost: 'Pistemenetykset',
    approach: 'Mallivastauksen idea',
    alternatives: 'Muut hyväksytyt tavat',
    notes: 'Huomiot',
    errorType: 'Virhetyyppi',
    attempt: (n: number, trail: string) => `Yritys ${n}: ${trail}`,
    sameAnswer: 'sama vastaus',
    marks: { passed: 'täytetty', partial: 'osittain', missed: 'puuttuu' },
    confidence: { High: 'varma arvio', Medium: 'kohtalaisen varma arvio', Low: 'epävarma arvio' },
    corrected: 'Korjasit pisteet',
    stale: 'Vastausta on muutettu tämän arvion jälkeen.',
    skippedImages: (n: number) => `${n} ${n === 1 ? 'kuva' : 'kuvaa'} jäi pois arvioinnista.`,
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
    gradeAll: (n: number) => `Grade all open tasks (${n})`,
    cancel: 'Cancel',
    brand: 'YO Grader',
    points: 'p.',
    criteria: 'Scoring by the HVP',
    correct: 'Correct',
    lost: 'Points lost',
    approach: 'Model approach',
    alternatives: 'Other accepted methods',
    notes: 'Notes',
    errorType: 'Error type',
    attempt: (n: number, trail: string) => `Attempt ${n}: ${trail}`,
    sameAnswer: 'same answer',
    marks: { passed: 'met', partial: 'partly met', missed: 'missed' },
    confidence: { High: 'high confidence', Medium: 'medium confidence', Low: 'low confidence' },
    corrected: 'You corrected the points',
    stale: 'The answer has changed since this grade.',
    skippedImages: (n: number) => `${n} ${n === 1 ? 'image was' : 'images were'} left out of this grade.`,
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

/** The look's colours, as CSS variables on the card (`paletteVars`), so a new look needs no re-render. */
const C = {
  ground: 'var(--color-ground)',
  raised: 'var(--color-raised)',
  tint: 'var(--color-tint)',
  line: 'var(--color-line)',
  faint: 'var(--color-faint)',
  muted: 'var(--color-muted)',
  ink2: 'var(--color-ink-2)',
  ink: 'var(--color-ink)',
  strong: 'var(--color-strong)',
  accent: 'var(--color-accent)',
  accentHover: 'var(--color-accent-hover)',
  onAccent: 'var(--color-on-accent)',
};

/**
 * The YO Grader app's look: Finlandica, and the colour picked in the app only on the grade button. Scores are point
 * blocks (one square per point) that land when a grade arrives. Motion follows the app and the system's Reduce
 * motion setting (`data-motion` on the card).
 */
const STYLES = `
:host { all: initial; display: block; margin: 12px 0 20px; font-family: ${FONT_STACK}; }
.card { border: 1px solid ${C.line}; border-radius: 14px; background: ${C.raised}; color: ${C.ink}; padding: 16px 18px; font-size: 16px; line-height: 1.5; }
.row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.brand { font-size: 15px; font-weight: 700; color: ${C.ink}; margin-left: auto; letter-spacing: -0.01em; }
button { font: inherit; font-weight: 600; border-radius: 10px; padding: 8px 16px; cursor: pointer; border: 1px solid ${C.accent}; background: ${C.accent}; color: ${C.onAccent}; }
button:hover { background: ${C.accentHover}; border-color: ${C.accentHover}; }
button.secondary { background: ${C.raised}; color: ${C.ink}; border-color: ${C.line}; }
button.secondary:hover { background: ${C.tint}; }
button:disabled { opacity: .6; cursor: progress; }
button:focus-visible, summary:focus-visible, a:focus-visible, textarea:focus-visible { outline: 2px solid ${C.ink}; outline-offset: 2px; }
button[hidden] { display: none; }
.attempts { font-size: 15px; color: ${C.ink2}; margin-top: 8px; }
.error-type { font-size: 15px; color: ${C.muted}; margin-top: 8px; }
.status { margin-top: 12px; font-size: 15px; color: ${C.ink2}; }
.status:empty { margin-top: 0; }
.status.loading { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.status.error { color: ${C.ink}; font-weight: 600; white-space: pre-wrap; border: 1.5px solid ${C.ink}; border-radius: 10px; padding: 8px 12px; }
.status.note { color: ${C.ink2}; white-space: pre-wrap; }

.pb-row { position: relative; display: flex; align-items: center; flex-wrap: wrap; gap: 12px; }
.pb-group { display: flex; gap: 4px; }
.pb { display: block; width: 20px; height: 20px; box-sizing: border-box; border-radius: 5px; border: 1.5px solid ${C.faint}; background: ${C.ground}; }
.pb-row-sm { gap: 8px; }
.pb-row-sm .pb-group { gap: 3px; }
.pb-row-sm .pb { width: 11px; height: 11px; border-radius: 3px; }
.pb-row-wait .pb { width: 14px; height: 14px; border-radius: 4px; }
.pb.full { background: ${C.ink}; border-color: ${C.ink}; }
.pb.half { background: linear-gradient(90deg, ${C.ink} 50%, ${C.ground} 50%); border-color: ${C.ink}; }
.pb.land-subtle { animation: pb-in 220ms cubic-bezier(.2,.8,.2,1) backwards; }
.pb.land-signature { animation: pb-pop 520ms cubic-bezier(.2,.7,.3,1) backwards; }
.pb.wait { animation: pb-wait 1200ms ease-in-out infinite; }
.pb-sheen { position: absolute; inset: -4px -8px; pointer-events: none; opacity: 0; background: linear-gradient(100deg, transparent 38%, color-mix(in srgb, ${C.raised} 72%, transparent) 50%, transparent 62%) 0 0 / 250% 100% no-repeat; animation: pb-sheen 900ms cubic-bezier(.4,0,.2,1) backwards; }
.score-pop { animation: score-pop 480ms cubic-bezier(.2,.7,.3,1) backwards; }
.enter { animation: enter 280ms cubic-bezier(.2,.8,.2,1) backwards; }
@keyframes pb-in { from { opacity: 0; transform: scale(.5); } }
@keyframes pb-pop { 0% { opacity: 0; transform: translateY(-16px) scale(.5); } 55% { opacity: 1; transform: translateY(0) scale(1.16); } 100% { transform: none; } }
@keyframes pb-wait { 50% { background: color-mix(in srgb, ${C.ink} 16%, ${C.ground}); border-color: color-mix(in srgb, ${C.ink} 27%, ${C.ground}); } }
@keyframes pb-sheen { from { background-position: 100% 0; opacity: 1; } to { background-position: 0 0; opacity: 1; } }
@keyframes score-pop { 40% { transform: scale(1.14); } }
@keyframes enter { from { opacity: 0; transform: translateY(6px); } }
.card[data-motion='off'] *, .card[data-motion='off'] *::before, .card[data-motion='off'] *::after { animation: none !important; transition: none !important; }
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }

.hero { margin-top: 14px; background: ${C.tint}; border-radius: 12px; padding: 14px 16px; display: grid; gap: 12px; }
.hero .row { gap: 12px; }
.hero .blocks { justify-self: start; }
.score { display: inline-block; transform-origin: left center; font-size: 30px; line-height: 1.1; font-weight: 700; color: ${C.ink}; }
.score small { font-size: 15px; font-weight: 400; color: ${C.muted}; margin-left: 10px; }
.stale, .skipped-images { font-size: 14px; color: ${C.ink}; background: ${C.raised}; border: 1px solid ${C.line}; border-radius: 6px; padding: 2px 8px; }
details { margin-top: 12px; border-top: 1px solid ${C.line}; padding-top: 10px; }
details > .body { margin-top: 6px; }
summary { cursor: pointer; font-size: 15px; font-weight: 600; color: ${C.ink}; border-radius: 4px; padding: 2px 0; list-style-position: inside; }
summary::marker { color: ${C.faint}; }
summary:hover { color: ${C.strong}; }
ul.criteria { list-style: none; margin: 0; padding: 0; }
ul.criteria li { display: grid; grid-template-columns: 22px 1fr auto; gap: 4px 8px; padding: 8px 0; border-top: 1px solid ${C.line}; }
ul.criteria li:first-child { border-top: 0; }
.mark { font-weight: 700; text-align: center; color: ${C.ink}; }
.mark.missed { color: ${C.muted}; }
.pts { display: flex; align-items: center; gap: 10px; white-space: nowrap; color: ${C.ink}; font-weight: 600; }
.feedback { grid-column: 2 / 4; font-size: 15px; color: ${C.ink2}; }
.rich p { margin: 0 0 6px; }
.rich p:last-child, .rich li > p { margin-bottom: 0; }
.rich ul, .rich ol { margin: 2px 0 6px; padding-left: 22px; }
.rich ul:last-child, .rich ol:last-child { margin-bottom: 0; }
.rich li { margin: 2px 0; }
.body.rich { color: ${C.ink2}; }
.footer { margin-top: 14px; padding-top: 10px; border-top: 1px solid ${C.line}; font-size: 14px; color: ${C.muted}; }
a.open-app { margin-left: auto; color: ${C.ink}; font-weight: 600; text-decoration: underline; text-underline-offset: 3px; text-decoration-thickness: 1px; border-radius: 4px; }
a.open-app:hover { color: ${C.strong}; }
.report { margin-top: 10px; font-size: 14px; }
.report[hidden], .report-box[hidden] { display: none; }
button.link { background: none; border: 0; padding: 0; color: ${C.muted}; font-weight: 400; font-size: 14px; text-decoration: underline; text-underline-offset: 3px; }
button.link:hover { color: ${C.ink}; background: none; }
.report-box { margin-top: 8px; display: grid; gap: 8px; }
.report-box label { font-weight: 600; color: ${C.ink}; }
.report-box textarea { font: inherit; font-size: 15px; color: ${C.ink}; padding: 8px 10px; border: 1px solid ${C.line}; border-radius: 10px; background: ${C.raised}; resize: vertical; min-height: 64px; }
.report-box .row button { font-size: 14px; padding: 6px 12px; }
.report-box button.report-send { background: ${C.ink}; border-color: ${C.ink}; color: ${C.ground}; }
.report-box button.report-send:hover { background: ${C.strong}; border-color: ${C.strong}; }
.report-msg { color: ${C.ink2}; white-space: pre-wrap; }
.report-msg.error { color: ${C.ink}; font-weight: 600; }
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

/** A row of point blocks. Hidden from screen readers: the score's text says the same. */
function blockRow(groups: { block: PointBlock; delay: number }[][], className: string, mode: LandingMode): HTMLElement {
  const row = document.createElement('div');
  row.className = `pb-row ${className}`;
  row.setAttribute('aria-hidden', 'true');
  for (const group of groups) {
    const g = document.createElement('span');
    g.className = 'pb-group';
    for (const { block, delay } of group) {
      const b = document.createElement('span');
      b.className = block === 'empty' ? 'pb' : `pb ${block}`;
      if (mode !== 'none' && block !== 'empty') {
        b.classList.add(`land-${mode}`);
        b.style.animationDelay = `${delay}ms`;
      }
      g.append(b);
    }
    row.append(g);
  }
  return row;
}

/** While grading: the task's points as empty blocks breathing in a wave (six when the task's points are unknown). */
function waitRow(maxScore: number | undefined): HTMLElement {
  const count =
    typeof maxScore === 'number' && Number.isFinite(maxScore) && maxScore > 0
      ? Math.min(Math.ceil(maxScore), POINT_BLOCK_LIMIT)
      : 6;
  const row = document.createElement('span');
  row.className = 'pb-row pb-row-wait';
  row.setAttribute('aria-hidden', 'true');
  const group = document.createElement('span');
  group.className = 'pb-group';
  for (let i = 0; i < count; i++) {
    const b = document.createElement('span');
    b.className = 'pb wait';
    b.style.animationDelay = `${i * LANDING_TIMING.waitStagger}ms`;
    group.append(b);
  }
  row.append(group);
  row.dataset.count = String(count);
  return row;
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

/** "DeepSeek · deepseek-v4-pro · 23 s · 1,3 ¢" (T3, T16); the duration and the cost are left out when not known. */
export function graderLine(grader: GraderInfo, language: UiLanguage = 'fi'): string {
  const parts = [grader.provider, grader.model].filter((part) => typeof part === 'string' && part.trim());
  const ms = Number(grader.durationMs);
  if (Number.isFinite(ms) && ms > 0) parts.push(`${Math.max(1, Math.round(ms / 1000))} s`);
  const cost = grader.usage?.costUsd;
  if (typeof cost === 'number' && Number.isFinite(cost)) {
    parts.push(formatCost(cost, language === 'en' ? 'en-GB' : 'fi-FI'));
  }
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
  /**
   * Busy state: the task's points as empty blocks in a waiting wave (`maxScore`, when known), and the stage. Shows
   * a Cancel button when the panel was given onCancel.
   */
  showLoading(stage: Localized, elapsedSeconds?: number, maxScore?: number): void;
  /** Idle state with a neutral note (e.g. after Cancel). */
  showNote(message: Localized): void;
  showError(message: Localized): void;
  /**
   * A grade. `landing`: how its point blocks arrive: `signature` for a grade that just finished (block by block,
   * criterion by criterion), `subtle` (the default) for one shown again. Motion settings can tone it down.
   * `skippedImages`: how many of the answer's screenshots the grade was made without (E4).
   */
  showResult(
    result: RevisionGradingResult,
    options?: { stale?: boolean; landing?: 'signature' | 'subtle'; skippedImages?: number }
  ): void;
  /** X7: offers to grade all `count` open tasks that need a grade; no button under 2. */
  setGradeAll(count: number): void;
  /** The YO Grader address the "Open in YO Grader" link (T8) points to. */
  setServerUrl(serverUrl: string): void;
  /** The motion setting from the app (full / subtle / off); the system's Reduce motion turns it off anyway. */
  setMotion(level: MotionLevel): void;
  /** The colours to use: Valkolakki's theme (`themePalette`), else the student's colour (`paletteFor`). */
  setPalette(palette: Palette): void;
}

/** Result sections; criteria are open by default, the rest collapsed (X1). */
type SectionKey = 'criteria' | 'correct' | 'lost' | 'approach' | 'alternatives' | 'notes';
const OPEN_BY_DEFAULT: ReadonlySet<SectionKey> = new Set(['criteria']);

type StatusState =
  | { kind: 'none' }
  | { kind: 'loading'; stage: Localized; elapsedSeconds?: number; maxScore?: number }
  | { kind: 'note' | 'error'; message: Localized };

export function createPanel(
  onGrade: () => void,
  initialLanguage: UiLanguage = 'fi',
  onCancel?: () => void,
  initialServerUrl = 'http://localhost:3000',
  onReport?: ReportHandler,
  initialMotion: MotionLevel = 'full',
  onGradeAll?: () => void
): PanelHandle {
  let language: UiLanguage = initialLanguage;
  let serverUrl = initialServerUrl;
  let motionSaved: unknown = initialMotion;
  registerFont(document);
  const reduceQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  const motion = () => effectiveMotion(motionSaved, reduceQuery?.matches ?? false);
  const host = document.createElement('div');
  host.setAttribute('data-yo-grader', '');
  const shadow = host.attachShadow({ mode: 'open' });

  const style = document.createElement('style');
  style.textContent = STYLES;
  const card = document.createElement('div');
  card.className = 'card';
  const applyPalette = (palette: Palette) => {
    for (const [name, value] of Object.entries(paletteVars(palette))) card.style.setProperty(name, value);
  };
  applyPalette(paletteFor(DEFAULT_COLOUR, 'light'));
  const applyMotion = () => (card.dataset.motion = motion());
  applyMotion();
  reduceQuery?.addEventListener?.('change', applyMotion);

  const row = document.createElement('div');
  row.className = 'row';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'grade';
  button.addEventListener('click', () => onGrade());
  const gradeAll = document.createElement('button');
  gradeAll.type = 'button';
  gradeAll.className = 'grade-all secondary';
  gradeAll.addEventListener('click', () => onGradeAll?.());
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'cancel secondary';
  cancel.hidden = true;
  cancel.addEventListener('click', () => onCancel?.());
  const brand = document.createElement('span');
  brand.className = 'brand';
  row.append(button, gradeAll, cancel, brand);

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
  let gradeAllCount = 0;
  let statusState: StatusState = { kind: 'none' };
  // `landing` is used by the first render of a result only; a re-render (language, address) doesn't replay it.
  let shown: { revision: RevisionGradingResult; notes: ResultNotes; landing: LandingMode } | null = null;
  // The waiting wave stays the same element while the stage and seconds change, so the wave runs on smoothly.
  let waiting: { row: HTMLElement; text: HTMLElement } | null = null;
  // Which sections the student opened or closed; kept when the language changes, reset for a new result.
  const openState = new Map<SectionKey, boolean>();

  const renderControls = () => {
    const hasResult = shown !== null;
    // Keep focus on the panel when Cancel disappears under the keyboard.
    const refocus = !busy && shadow.activeElement === cancel;
    button.disabled = busy;
    button.textContent = hasResult ? t().regrade : t().grade;
    button.classList.toggle('secondary', hasResult);
    gradeAll.textContent = t().gradeAll(gradeAllCount);
    gradeAll.hidden = busy || gradeAllCount < 2;
    cancel.textContent = t().cancel;
    cancel.hidden = !(busy && onCancel);
    brand.textContent = t().brand;
    if (refocus) button.focus();
  };

  const renderStatus = () => {
    const s = statusState;
    if (s.kind === 'loading') {
      const stage = localize(s.stage, language);
      const next = waitRow(s.maxScore);
      if (!waiting || waiting.row.dataset.count !== next.dataset.count) {
        waiting = { row: next, text: document.createElement('span') };
        status.className = 'status loading';
        status.replaceChildren(waiting.row, waiting.text);
      }
      waiting.text.textContent = s.elapsedSeconds ? `${stage} (${t().elapsed(s.elapsedSeconds)})` : stage;
      return;
    }
    waiting = null;
    status.replaceChildren();
    status.className = s.kind === 'none' ? 'status' : `status ${s.kind}`;
    if (s.kind !== 'none') status.textContent = localize(s.message, language);
  };

  const renderResultArea = () => {
    // Read the open state from the DOM (the toggle event comes later, so it could miss a fresh click).
    for (const details of result.querySelectorAll<HTMLDetailsElement>('details[data-section]'))
      openState.set(details.dataset.section as SectionKey, details.open);
    if (!shown) return result.replaceChildren();
    const mode = landingMode(shown.landing, motion());
    shown.landing = 'none';
    result.replaceChildren(renderResult(shown.revision, t(), shown.notes, openState, serverUrl, mode));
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
    showLoading(stage, elapsedSeconds, maxScore) {
      setStatus({ kind: 'loading', stage, elapsedSeconds, maxScore }, true);
    },
    showNote(message) {
      setStatus({ kind: 'note', message }, false);
    },
    showError(message) {
      setStatus({ kind: 'error', message }, false);
    },
    showResult(revision, options = {}) {
      shown = {
        revision,
        notes: { stale: options.stale === true, skippedImages: options.skippedImages ?? 0 },
        landing: options.landing ?? 'subtle',
      };
      result.replaceChildren();
      openState.clear();
      renderResultArea();
      setStatus({ kind: 'none' }, false);
    },
    setGradeAll(count) {
      if (count === gradeAllCount) return;
      gradeAllCount = count;
      renderControls();
    },
    setServerUrl(next) {
      if (typeof next !== 'string' || next === serverUrl) return;
      serverUrl = next;
      renderResultArea();
    },
    setMotion(next) {
      motionSaved = next;
      applyMotion();
    },
    setPalette: applyPalette,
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
    const blocks = criterionBlocks(item);
    if (blocks) pts.append(blockRow([blocks.map((block) => ({ block, delay: 0 }))], 'pb-row-sm', 'none'));
    pts.append(
      `${formatPoints(Number(item.pointsEarned) || 0)} / ${formatPoints(Number(item.pointsAllocated) || 0)} ${t.points}`
    );
    li.append(mark, richText(item.criterion, 'criterion'), pts);
    if (item.feedback) li.append(richText(item.feedback, 'feedback'));
    list.append(li);
  }
  return list;
}

/** What to know about a grade before trusting it, shown as badges next to the score. */
interface ResultNotes {
  stale: boolean;
  skippedImages: number;
}

function renderResult(
  revision: RevisionGradingResult,
  t: (typeof TEXT)[UiLanguage],
  notes: ResultNotes,
  openState: Map<SectionKey, boolean>,
  serverUrl: string,
  mode: LandingMode
): HTMLElement {
  const wrap = document.createElement('div');
  if (mode !== 'none') wrap.className = 'enter';
  const task = revision.tasks[0];

  // The score (its text first, so it reads the same without the blocks) and the points as blocks under it.
  const hero = document.createElement('div');
  hero.className = 'hero';
  const header = document.createElement('div');
  header.className = 'row';
  const score = document.createElement('span');
  score.className = 'score';
  score.textContent = `${formatPoints(effectiveScore(revision))} / ${formatPoints(revision.maxScore)} ${t.points}`;
  const confidence = document.createElement('small');
  confidence.textContent = isCorrected(revision) ? t.corrected : t.confidence[revision.confidence] || '';
  score.append(confidence);
  header.append(score);
  const addBadge = (className: string, text: string) => {
    const badge = document.createElement('span');
    badge.className = className;
    badge.textContent = text;
    header.append(badge);
  };
  if (notes.stale) addBadge('stale', t.stale);
  if (notes.skippedImages > 0) addBadge('skipped-images', t.skippedImages(notes.skippedImages));
  hero.append(header);

  const layout = gradePointBlocks(revision);
  if (layout) {
    const plan = landing(layout, mode);
    const row = blockRow(plan.groups, 'blocks', mode);
    if (plan.end > 0) {
      // The score pops as the last block settles; a signature landing also sends a sheen across the blocks.
      score.classList.add('score-pop');
      score.style.animationDelay = `${plan.popAt}ms`;
      if (mode === 'signature') {
        const sheen = document.createElement('span');
        sheen.className = 'pb-sheen';
        sheen.style.animationDelay = `${plan.popAt}ms`;
        row.append(sheen);
      }
    }
    hero.append(row);
  }
  wrap.append(hero);

  const trail = attemptTrail(revision, t);
  if (trail) hero.append(trail);

  if (task) renderSections(wrap, task, revision, t, openState);

  const footer = renderFooter(revision, t, serverUrl);
  if (footer) wrap.append(footer);
  return wrap;
}

/** X5: "Yritys 3: 4 → 7 → 9 p.", when the task was graded before. */
function attemptTrail(revision: RevisionGradingResult, t: (typeof TEXT)[UiLanguage]): HTMLElement | null {
  const history = attemptHistory(revision);
  if (history.length < 2) return null;
  const sameMax = history.every((a) => a.maxScore === revision.maxScore);
  const trail = history.map((a, i) => {
    const points = formatPoints(a.totalScore) + (sameMax ? '' : ` / ${formatPoints(a.maxScore)}`);
    const unit = !sameMax || i === history.length - 1 ? ` ${t.points}` : '';
    // T22: this attempt graded the same answer as the one before it.
    const same = i > 0 && history[i - 1].answerChanged === false ? ` (${t.sameAnswer})` : '';
    return points + unit + same;
  });
  const line = document.createElement('div');
  line.className = 'attempts';
  line.textContent = t.attempt(history.length, trail.join(' → '));
  return line;
}

/** The lost points and, X5, the kind of error behind them. */
function lostPoints(task: RevisionGradingResult['tasks'][number], t: (typeof TEXT)[UiLanguage]): HTMLElement {
  const body = richText(task.pointsLostExplanation ?? '');
  if (task.errorClassification && task.errorClassification !== 'None') {
    const line = document.createElement('div');
    line.className = 'error-type';
    line.textContent = `${t.errorType}: ${errorClassLabel(task.errorClassification, t === TEXT.en ? 'en' : 'fi')}`;
    body.append(line);
  }
  return body;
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
    wrap.append(section('lost', t.lost, lostPoints(task, t), openState));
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
    const line = graderLine(revision.grader, t === TEXT.en ? 'en' : 'fi');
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
