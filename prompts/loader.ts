/**
 * Grading instructions for one typed answer (from the Valkolakki extension), graded against the
 * task's HVP. The prompt text lives in the .md files next to this one and is read at runtime from
 * <repo root>/prompts, the same way server/storage.ts finds data/. {{name}} placeholders are filled
 * in one pass, so text inserted into a placeholder is never scanned again.
 *
 * Files (each ends with one newline, which is not part of the text):
 * - system-template.md   the system prompt, with {{roleLine}}, {{commonInput}}, {{subjectRules}},
 *                        {{commonScoring}}, {{languageLine}}, {{skillKeys}}, {{errorClassList}} and
 *                        {{outputSchema}}
 * - common-input.md      what the model receives and how to read it
 * - common-scoring.md    how to score this one answer
 * - output-schema.md     the JSON shape, with {{subject}} and {{errorClasses}}
 * - error-classes.md     one "<ErrorClass>: <when to use it>" line per value of ERROR_CLASSES (T4); the
 *                        values and their order come from the contract, the file only describes them
 * - roles/*.md           the subject (and math level) the grader is for
 * - subjects/*.md        each subject's YTL grading rules; math is math-common.md with
 *                        {{mathStructure}} filled from math-structure-pitka.md or -lyhyt.md
 * - languages/*.md       which language to write the feedback in
 * - task-skills.md       T28: labelling the tasks of an opened exam with their skill, with {{subjectName}},
 *                        {{skillKeys}} and {{exampleSkill}}; not part of the grading prompt
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ERROR_CLASSES, type Subject } from '@contract/types';
import { SKILLS_BY_SUBJECT } from '@domain/skills';

export type MathLevel = 'pitka' | 'lyhyt';
export type FeedbackLanguage = 'fi' | 'en';

const PROMPTS_DIR = path.join(process.cwd(), 'prompts');
const cache = new Map<string, string>();

/** Reads one prompt file (path relative to prompts/), without its final newline. */
function readPrompt(file: string): string {
  let text = cache.get(file);
  if (text === undefined) {
    text = readFileSync(path.join(PROMPTS_DIR, file), 'utf8').replace(/\n$/, '');
    cache.set(file, text);
  }
  return text;
}

/** Replaces every {{name}} in the template; an unknown name is an error, not an empty string. */
function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, name: string) => {
    if (!(name in values)) throw new Error(`Prompt placeholder {{${name}}} has no value.`);
    return values[name];
  });
}

function subjectRoleLine(subject: Subject, mathLevel?: MathLevel): string {
  if (subject === 'math') return readPrompt(mathLevel === 'lyhyt' ? 'roles/math-lyhyt.md' : 'roles/math-pitka.md');
  if (subject === 'physics') return readPrompt('roles/physics.md');
  return readPrompt('roles/chemistry.md');
}

/**
 * The subject's grading rules. Math is the common principles with the level's exam-structure
 * block in {{mathStructure}}; math without a level uses pitkä, like its role line.
 */
function subjectRules(subject: Subject, mathLevel?: MathLevel): string {
  if (subject === 'math') {
    return fill(readPrompt('subjects/math-common.md'), {
      mathStructure: readPrompt(
        mathLevel === 'lyhyt' ? 'subjects/math-structure-lyhyt.md' : 'subjects/math-structure-pitka.md'
      ),
    });
  }
  if (subject === 'physics') return readPrompt('subjects/physics.md');
  return readPrompt('subjects/chemistry.md');
}

/** The canonical skill keys the model may tag, quoted for the prompt. */
function skillKeyList(subject: Subject): string {
  return SKILLS_BY_SUBJECT[subject].map((skill) => `"${skill}"`).join(', ');
}

/**
 * T4: what each ErrorClass means, from error-classes.md. A line for a class that is not in the contract, or a
 * second line for one class, is an error in this lane's file and throws. A contract class with no line is still
 * listed, without a description (see errorClassList), so a new class in the contract never stops grading; the
 * prompts test flags it.
 */
function errorClassDescriptions(): Map<string, string> {
  const descriptions = new Map<string, string>();
  for (const line of readPrompt('error-classes.md').split('\n')) {
    const match = /^(\w+): (.+)$/.exec(line);
    if (!match) throw new Error(`error-classes.md: expected "<class>: <description>", got "${line}".`);
    const [, name, description] = match;
    if (!(ERROR_CLASSES as readonly string[]).includes(name)) {
      throw new Error(`error-classes.md describes "${name}", which is not in ERROR_CLASSES.`);
    }
    if (descriptions.has(name)) throw new Error(`error-classes.md describes "${name}" twice.`);
    descriptions.set(name, description);
  }
  return descriptions;
}

/**
 * The errorClassification values, one "- value: description" line each (just "- value" for a class that
 * error-classes.md doesn't describe yet), in contract order.
 */
function errorClassList(): string {
  const descriptions = errorClassDescriptions();
  return ERROR_CLASSES.map((name) => {
    const description = descriptions.get(name);
    return description ? `- ${name}: ${description}` : `- ${name}`;
  }).join('\n');
}

/** T4: the ERROR_CLASSES values that error-classes.md doesn't describe; the prompts test expects none. */
export function undescribedErrorClasses(): string[] {
  const descriptions = errorClassDescriptions();
  return ERROR_CLASSES.filter((name) => !descriptions.has(name));
}

/**
 * System prompt for grading ONE typed exam answer against its HVP.
 * Output is strict JSON shaped like a single-task RevisionGradingResult.
 */
export function getTypedAnswerSystemPrompt(
  subject: Subject,
  mathLevel?: MathLevel,
  language: FeedbackLanguage = 'fi'
): string {
  return fill(readPrompt('system-template.md'), {
    roleLine: subjectRoleLine(subject, mathLevel),
    commonInput: readPrompt('common-input.md'),
    subjectRules: subjectRules(subject, mathLevel),
    commonScoring: readPrompt('common-scoring.md'),
    languageLine: readPrompt(language === 'fi' ? 'languages/fi.md' : 'languages/en.md'),
    skillKeys: skillKeyList(subject),
    errorClassList: errorClassList(),
    outputSchema: fill(readPrompt('output-schema.md'), { subject, errorClasses: ERROR_CLASSES.join(' | ') }),
  });
}

export interface TypedAnswerPromptInput {
  questionId: string;
  questionText: string;
  maxScore?: number;
  answerText: string;
  imageCount: number;
  hvpText: string;
  hvpVersion?: string;
  examTitle?: string;
}

/**
 * User message for typed-answer grading: labelled blocks for the task, the HVP and the answer.
 */
/**
 * The line about the answer's images. The extension writes "[kuva N]" where a screenshot was pasted, but sends only the
 * ones it could load, so with one missing the numbers and the attachments no longer match (PT4).
 */
function imageNote(answerText: string, imageCount: number): string | null {
  const markers = answerText.match(/\[kuva \d+\]/g)?.length ?? 0;
  if (markers > imageCount) {
    const attached =
      imageCount === 0
        ? 'none could be attached.'
        : `only ${imageCount} could be attached, after this text in answer order. The marker numbers may not match the attachments, so tell from the content which image is which.`;
    return `\n(The text marks ${markers} pasted image${markers === 1 ? '' : 's'}, but ${attached} Do not guess what a missing image shows. Say in confidenceNotes how many images were missing.)`;
  }
  if (imageCount === 0) return null;
  return `\n(The answer also contains ${imageCount} pasted image${imageCount === 1 ? '' : 's'}, attached after this text in answer order.)`;
}

export function buildTypedAnswerUserPrompt(input: TypedAnswerPromptInput): string {
  const answer = input.answerText.trim() || '(no text)';
  return [
    input.examTitle ? `EXAM: ${input.examTitle}` : null,
    `TASK: ${input.questionId}`,
    input.maxScore ? `MAXIMUM SCORE: ${input.maxScore} p.` : 'MAXIMUM SCORE: take it from the HVP.',
    input.hvpVersion ? `HVP VERSION: ${input.hvpVersion}` : null,
    '',
    '=== TASK TEXT ===',
    input.questionText.trim(),
    '',
    '=== HYVÄN VASTAUKSEN PIIRTEET (HVP) ===',
    input.hvpText.trim(),
    '',
    "=== STUDENT'S ANSWER ===",
    answer,
    imageNote(answer, input.imageCount),
    '',
    'Grade this answer against the HVP and return the JSON.',
  ]
    .filter((l) => l !== null)
    .join('\n');
}

const SUBJECT_NAMES: Record<Subject, string> = { math: 'mathematics', physics: 'physics', chemistry: 'chemistry' };

/** T28: how much of a task's text is sent. The end is kept, because a subtask's own question comes last. */
const TASK_TEXT_START = 700;
const TASK_TEXT_END = 1300;

/** T28: the instructions for labelling an exam's tasks. The reply is JSON: `{ "<task number>": "<skill>" | "none" }`. */
export function getTaskSkillsSystemPrompt(subject: Subject): string {
  return fill(readPrompt('task-skills.md'), {
    subjectName: SUBJECT_NAMES[subject],
    skillKeys: skillKeyList(subject),
    exampleSkill: SKILLS_BY_SUBJECT[subject][0],
  });
}

/** T28: the tasks to label, each under its number. */
export function buildTaskSkillsUserPrompt(tasks: { taskId: string; text: string }[]): string {
  return tasks
    .map(({ taskId, text }) => {
      const full = text.trim();
      const shown =
        full.length > TASK_TEXT_START + TASK_TEXT_END
          ? `${full.slice(0, TASK_TEXT_START)} […] ${full.slice(-TASK_TEXT_END)}`
          : full;
      return `=== TASK ${taskId} ===\n${shown}`;
    })
    .join('\n\n');
}
