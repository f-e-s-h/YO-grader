/**
 * Reads a task, the student's typed answer and the task's HVP out of the
 * Valkolakki.com exam view.
 *
 * Valkolakki renders exams with YTL's open-source exam engine (digabi/exam-engine),
 * inside a same-origin iframe at /exam. Every selector this extension depends on is
 * in SELECTORS below; the fixture tests in extension/test show which one broke if
 * the markup changes. Markup observed in December 2026:
 *
 *   .e-exam-question[data-annotation-anchor="2.1"]        a task or subtask (nested)
 *     > h3|h4.exam-question-title
 *         .exam-question-title__display-number           "2.1"
 *         .e-score                                       "7 p."
 *     > .exam-question-instruction                       task text (top-level tasks)
 *     > .text-answer-container > .text-answer            the answer (rich text or single line)
 *         img.equation[data-latex]                       equations; since December 2026 data-latex is often
 *                                                        empty and the LaTeX is in alt and in src
 *                                                        (/math.svg?latex=…), see equationLatex
 *         img[src^="/ktp/authorized/screenshot/"]        pasted screenshots
 *     > .e-grading-instruction(.e-grading-instruction--open)   the HVP, content rendered only when open
 *         .e-grading-versions__tab--selected .e-grading-versions__name   "Alustavat" | "Lopulliset"
 *   .e-formula svg > title                               formulas, LaTeX in the SVG <title>
 *   .e-screen-reader-only                                spoken duplicate of a formula (skipped)
 */

import type { TaskIndexTask } from '@contract/types';

export const SELECTORS = {
  examRoot: '.e-exam',
  examTitle: '.e-exam-heading h1',
  examDate: '.e-exam-heading + p, .main-exam > p',
  question: '.e-exam-question',
  ownTitle: ':scope > .exam-question-title',
  displayNumber: '.exam-question-title__display-number',
  score: '.e-score',
  ownInstruction: ':scope > .exam-question-instruction',
  textAnswer: '.text-answer',
  gradingInstruction: '.e-grading-instruction',
  gradingInstructionOpen: 'e-grading-instruction--open',
  gradingContent: '.e-grading-instruction__content',
  gradingVersions: '.e-grading-versions',
  gradingVersionSelected: '.e-grading-versions__tab--selected .e-grading-versions__name',
  formula: '.e-formula',
  screenReaderOnly: '.e-screen-reader-only',
  equationImage: 'img.equation, img[data-latex]',
} as const;

export type SupportedSubject = 'math' | 'physics' | 'chemistry';

export interface ExamInfo {
  subject: SupportedSubject | null;
  mathLevel?: 'pitka' | 'lyhyt';
  /** Stable key for the exam, e.g. "valkolakki:kemia/kevat-2025". */
  examKey?: string;
  /** Heading and date, e.g. "FI – Kemia, 26.3.2025". */
  examTitle?: string;
}

export interface ExtractedTask {
  questionId: string;
  questionText: string;
  maxScore?: number;
  answerText: string;
  /** src of every non-equation image in the answer(s), in order. */
  imageSrcs: string[];
  /** Equations in the answer(s) whose LaTeX couldn't be read (written as "[kaava]"). Not graded when > 0. */
  unreadableEquations: number;
  hvpText: string;
  hvpVersion?: string;
}

// ---------------------------------------------------------------------------
// Rich text → plain text (formulas as $LaTeX$)
// ---------------------------------------------------------------------------

const SUBSCRIPT: Record<string, string> = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉',
  '+': '₊',
  '-': '₋',
  '=': '₌',
  '(': '₍',
  ')': '₎',
};
const SUPERSCRIPT: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '+': '⁺',
  '-': '⁻',
  '−': '⁻',
  '=': '⁼',
  '(': '⁽',
  ')': '⁾',
  n: 'ⁿ',
};

function mapScript(text: string, table: Record<string, string>, fallbackPrefix: string): string {
  const chars = [...text.trim()];
  if (chars.length > 0 && chars.every((c) => table[c])) return chars.map((c) => table[c]).join('');
  return `${fallbackPrefix}{${text.trim()}}`;
}

const BLOCK_TAGS = new Set([
  'P',
  'DIV',
  'LI',
  'UL',
  'OL',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'TR',
  'TABLE',
  'BLOCKQUOTE',
  'PRE',
  'SECTION',
  'FIGURE',
]);
const SKIP_TAGS = new Set(['BUTTON', 'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE']);

export interface TextOptions {
  /** Collects src of non-equation images; when omitted, images are dropped. */
  images?: string[];
  /** Elements matching this selector are skipped entirely. */
  skip?: string;
  /** Collects equation images whose LaTeX couldn't be read (see equationLatex). */
  missingEquations?: Element[];
}

/** LaTeX of a rendered formula: the MathJax SVG <title>, or the screen-reader text. */
function formulaLatex(el: Element): string {
  const title = el.querySelector('svg title')?.textContent?.trim();
  if (title) return title;
  const reader = el.nextElementSibling?.matches(SELECTORS.screenReaderOnly) ? el.nextElementSibling.textContent : '';
  return (reader || el.textContent || '').trim();
}

/**
 * LaTeX of an equation image: `data-latex`, else `alt`, else the `latex` parameter of its
 * `/math.svg?latex=…` src. Valkolakki often leaves `data-latex` empty. '' when none has it.
 */
export function equationLatex(img: Element): string {
  const fromData = img.getAttribute('data-latex')?.trim();
  if (fromData) return fromData;
  const fromAlt = img.getAttribute('alt')?.trim();
  if (fromAlt) return fromAlt;
  // Not URLSearchParams: it would read a raw "+" as a space.
  const param = /[?&]latex=([^&#]*)/.exec(img.getAttribute('src') || '');
  if (param) {
    try {
      return decodeURIComponent(param[1]).trim();
    } catch {
      // A malformed escape: unreadable.
    }
  }
  return '';
}

/**
 * Converts exam-engine rich text (task text, HVP or a student's answer) into plain text.
 * Formulas and equation images become $LaTeX$, sub/superscripts become Unicode where
 * possible, block elements become line breaks and other images become "[kuva N]".
 */
export function elementToText(root: Element, options: TextOptions = {}): string {
  const out: string[] = [];

  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      out.push((node.textContent || '').replace(/\s+/g, ' '));
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as Element;
    const tag = el.tagName.toUpperCase();

    if (SKIP_TAGS.has(tag)) return;
    if (options.skip && el.matches(options.skip)) return;
    if (el.matches(SELECTORS.screenReaderOnly)) return;
    if (el.matches(SELECTORS.formula)) {
      out.push(` $${formulaLatex(el)}$ `);
      return;
    }
    if (tag === 'svg' || tag === 'SVG') return;
    if (tag === 'IMG') {
      if (el.matches(SELECTORS.equationImage)) {
        const latex = equationLatex(el);
        if (latex) {
          out.push(` $${latex}$ `);
        } else {
          // Never an empty "$$": it would read as display math around the text that follows.
          options.missingEquations?.push(el);
          out.push(' [kaava] ');
        }
      } else if (options.images) {
        const src = el.getAttribute('src');
        if (src) {
          options.images.push(src);
          out.push(` [kuva ${options.images.length}] `);
        }
      }
      return;
    }
    if (tag === 'INPUT' || tag === 'TEXTAREA') {
      out.push((el as HTMLInputElement).value || '');
      return;
    }
    if (tag === 'BR') {
      out.push('\n');
      return;
    }
    if (tag === 'SUB' || tag === 'SUP') {
      const inner = elementToText(el, options);
      out.push(tag === 'SUB' ? mapScript(inner, SUBSCRIPT, '_') : mapScript(inner, SUPERSCRIPT, '^'));
      return;
    }
    if (tag === 'TD' || tag === 'TH') {
      el.childNodes.forEach(walk);
      out.push(' | ');
      return;
    }

    const block = BLOCK_TAGS.has(tag);
    if (block) out.push('\n');
    el.childNodes.forEach(walk);
    if (block) out.push('\n');
  };

  root.childNodes.forEach(walk);
  return out
    .join('')
    .replace(/[ \t ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// ---------------------------------------------------------------------------
// Exam structure
// ---------------------------------------------------------------------------

/** "2.1" from a task element ("2." → "2"). */
export function questionNumber(question: Element): string {
  const raw = question.querySelector(`${SELECTORS.ownTitle} ${SELECTORS.displayNumber}`)?.textContent || '';
  return raw.trim().replace(/\.$/, '');
}

/** Points from the task's own title, e.g. "7 p." → 7. */
export function questionMaxScore(question: Element): number | undefined {
  const raw = question.querySelector(`${SELECTORS.ownTitle} ${SELECTORS.score}`)?.textContent || '';
  const match = raw.replace(',', '.').match(/(\d+(?:\.\d+)?)/);
  return match ? Number(match[1]) : undefined;
}

function questionTitleText(question: Element): string {
  const title = question.querySelector(SELECTORS.ownTitle);
  if (!title) return '';
  return elementToText(title, { skip: `${SELECTORS.displayNumber}, ${SELECTORS.score}` });
}

/**
 * Full text of a task: every enclosing task's title and instruction, from the
 * top-level task down to this one, so a subtask carries its shared context.
 */
export function questionText(question: Element): string {
  const chain: Element[] = [];
  for (let q: Element | null = question; q; q = q.parentElement?.closest(SELECTORS.question) ?? null) {
    chain.unshift(q);
  }
  const parts: string[] = [];
  for (const q of chain) {
    const number = questionNumber(q);
    const title = questionTitleText(q);
    parts.push([number, title].filter(Boolean).join(' '));
    const instruction = q.querySelector(SELECTORS.ownInstruction);
    if (instruction) parts.push(elementToText(instruction));
  }
  return parts.filter(Boolean).join('\n\n');
}

/** The task an HVP block belongs to. */
export function gradingScope(gradingInstruction: Element): Element | null {
  return gradingInstruction.closest(SELECTORS.question);
}

/** Text answers covered by an HVP block: all answers inside its task, in document order. */
export function answersInScope(scope: Element): Element[] {
  return [...scope.querySelectorAll(SELECTORS.textAnswer)];
}

/** Text of one answer field: a rich-text editor, or a single-line input. */
export function answerElementText(answer: Element, images?: string[], missingEquations?: Element[]): string {
  if (answer instanceof HTMLInputElement || answer instanceof HTMLTextAreaElement) return answer.value.trim();
  return elementToText(answer, { images, missingEquations });
}

export function isGradingInstructionOpen(gradingInstruction: Element): boolean {
  return (
    gradingInstruction.classList.contains(SELECTORS.gradingInstructionOpen) &&
    !!gradingInstruction.querySelector(SELECTORS.gradingContent)
  );
}

export function extractHvp(gradingInstruction: Element): { text: string; version?: string } {
  const content = gradingInstruction.querySelector(SELECTORS.gradingContent);
  if (!content) return { text: '' };
  const version = content.querySelector(SELECTORS.gradingVersionSelected)?.textContent?.trim() || undefined;
  return { text: elementToText(content, { skip: SELECTORS.gradingVersions }), version };
}

/** Stands for an empty field in a task with several. */
const EMPTY_FIELD = '(tyhjä)';

/** Whether anything has been answered: a task with several fields has text (their labels) even when all are empty. */
export function hasAnswer(task: Pick<ExtractedTask, 'answerText' | 'imageSrcs'>): boolean {
  if (task.imageSrcs.length > 0) return true;
  const fields = task.answerText.split(/^\[[^\]\n]*\]$/m);
  return fields.some((field) => field.trim() !== '' && field.trim() !== EMPTY_FIELD);
}

/**
 * Everything needed to grade the task an open HVP block belongs to. Returns null if the
 * block is not inside a task or the task has no text answer (e.g. multiple choice only).
 */
export function extractTask(gradingInstruction: Element): ExtractedTask | null {
  const scope = gradingScope(gradingInstruction);
  if (!scope) return null;
  const answers = answersInScope(scope);
  if (answers.length === 0) return null;

  const imageSrcs: string[] = [];
  const missingEquations: Element[] = [];
  let answerText: string;
  if (answers.length === 1) {
    answerText = answerElementText(answers[0], imageSrcs, missingEquations);
  } else {
    // An HVP that covers several answer fields: label each with its subtask number.
    answerText = answers
      .map((answer) => {
        const owner = answer.closest(SELECTORS.question);
        const label = owner ? questionNumber(owner) : '';
        const text = answerElementText(answer, imageSrcs, missingEquations) || EMPTY_FIELD;
        return `[${label}]\n${text}`;
      })
      .join('\n\n');
  }

  const hvp = extractHvp(gradingInstruction);
  return {
    questionId: questionNumber(scope),
    questionText: questionText(scope),
    maxScore: questionMaxScore(scope),
    answerText,
    imageSrcs,
    unreadableEquations: missingEquations.length,
    hvpText: hvp.text,
    hvpVersion: hvp.version,
  };
}

/**
 * T28: the exam's tasks that can be graded one by one, open or not: every task with its own HVP and a text answer. A
 * task whose subtasks have an HVP of their own is left out, since they are listed themselves. A number that appears
 * twice (one task with two answer fields) counts once.
 */
export function extractTaskIndex(root: ParentNode): TaskIndexTask[] {
  const scopes = new Set<Element>();
  for (const block of root.querySelectorAll(SELECTORS.gradingInstruction)) {
    const scope = gradingScope(block);
    if (scope && answersInScope(scope).length > 0) scopes.add(scope);
  }
  const tasks = new Map<string, TaskIndexTask>();
  for (const scope of scopes) {
    const taskId = questionNumber(scope);
    if (!taskId || tasks.has(taskId)) continue;
    if ([...scope.querySelectorAll(SELECTORS.question)].some((inner) => scopes.has(inner))) continue;
    tasks.set(taskId, { taskId, maxScore: questionMaxScore(scope), text: questionText(scope) });
  }
  return [...tasks.values()];
}

// ---------------------------------------------------------------------------
// Which exam is this?
// ---------------------------------------------------------------------------

const SLUG_SUBJECTS: Record<string, Pick<ExamInfo, 'subject' | 'mathLevel'>> = {
  'matematiikka-pitka': { subject: 'math', mathLevel: 'pitka' },
  'matematiikka-lyhyt': { subject: 'math', mathLevel: 'lyhyt' },
  fysiikka: { subject: 'physics' },
  kemia: { subject: 'chemistry' },
};

/** Subject from an exam heading such as "FI – Matematiikka, pitkä oppimäärä" or "SV – Kemi". */
export function subjectFromTitle(title: string): Pick<ExamInfo, 'subject' | 'mathLevel'> {
  const t = title.toLowerCase();
  if (/matematiikka|matematik/.test(t)) {
    if (/lyhyt|kort/.test(t)) return { subject: 'math', mathLevel: 'lyhyt' };
    return { subject: 'math', mathLevel: 'pitka' };
  }
  if (/fysiikka|fysik/.test(t)) return { subject: 'physics' };
  if (/kemia|kemi\b/.test(t)) return { subject: 'chemistry' };
  return { subject: null };
}

/**
 * Identifies the exam from the exam frame. Valkolakki opens shared exams at
 * /exam?share=/yo-kokeet/<subject-slug>/<period>; when the exam was picked another
 * way, the heading decides.
 */
export function detectExam(doc: Document, href: string): ExamInfo {
  const heading = doc.querySelector(SELECTORS.examTitle)?.textContent?.trim() || '';
  const date = doc.querySelector(SELECTORS.examDate)?.textContent?.trim() || '';
  const examTitle = [heading, date].filter(Boolean).join(', ') || undefined;

  let share = '';
  try {
    share = new URL(href).searchParams.get('share') || '';
  } catch {
    // not a URL: fall back to the heading
  }
  const match = share.match(/\/yo-kokeet\/([a-z0-9-]+)\/([a-z0-9-]+)/);
  if (match) {
    const fromSlug = SLUG_SUBJECTS[match[1]];
    const subject = fromSlug ?? { subject: null };
    return { ...subject, examKey: `valkolakki:${match[1]}/${match[2]}`, examTitle };
  }

  const fromTitle = subjectFromTitle(heading);
  const key = heading ? `valkolakki:${heading}${date ? ` ${date}` : ''}` : undefined;
  return { ...fromTitle, examKey: key, examTitle };
}
