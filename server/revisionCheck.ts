/** The check every grade from outside passes: an import (T9) and the other computers' sync files (L12). */
import { SUBJECTS } from '@domain/skills';

const CONFIDENCES = ['High', 'Medium', 'Low'];

export const isObject = (value: unknown): value is Record<string, any> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const isNumber = (value: unknown) => typeof value === 'number' && Number.isFinite(value);
const isDate = (value: unknown) => typeof value === 'string' && !Number.isNaN(Date.parse(value));
const isOptionalText = (value: unknown) => value === undefined || value === null || typeof value === 'string';

/** Optional text fields the app and the panel show as text: any other type would crash the page that shows it. */
const GRADE_TEXT_FIELDS = ['taskLabel', 'rawReport', 'confidenceNotes', 'source', 'examTitle', 'examKey', 'hvpVersion'];
const TASK_TEXT_FIELDS = [
  'taskTitle',
  'whatIsCorrect',
  'pointsLostExplanation',
  'errorClassification',
  'correctApproach',
  'alternativePaths',
];

/** Why a grade's text fields, submission (T1), grader (T3) or criteria can't be shown, or undefined. */
function displayProblem(r: Record<string, any>): string | undefined {
  const badField = GRADE_TEXT_FIELDS.find((key) => !isOptionalText(r[key]));
  if (badField) return `has a field ${badField} that is not text`;
  for (const t of r.tasks) {
    const badTaskField = TASK_TEXT_FIELDS.find((key) => !isOptionalText(t[key]));
    if (badTaskField) return `has a task whose ${badTaskField} is not text`;
    if (t.criteriaChecklist != null) {
      const ok =
        Array.isArray(t.criteriaChecklist) &&
        t.criteriaChecklist.every(
          (c: unknown) => isObject(c) && isOptionalText(c.criterion) && isOptionalText(c.feedback)
        );
      if (!ok) return 'has a task with malformed criteria';
    }
  }
  if (r.submission != null) {
    const s = r.submission;
    const ok =
      isObject(s) &&
      typeof s.answerText === 'string' &&
      typeof s.questionText === 'string' &&
      typeof s.hvpText === 'string' &&
      isOptionalText(s.hvpVersion) &&
      isNumber(s.imageCount);
    if (!ok) return 'has a malformed submission';
  }
  if (r.grader != null) {
    const g = r.grader;
    const ok =
      isObject(g) &&
      typeof g.provider === 'string' &&
      typeof g.model === 'string' &&
      (g.durationMs === undefined || isNumber(g.durationMs)) &&
      (g.usage === undefined || (isObject(g.usage) && Object.values(g.usage).every(isNumber)));
    if (!ok) return 'has a malformed grader';
  }
  if (r.correction != null) {
    const c = r.correction;
    const ok = isObject(c) && isNumber(c.totalScore) && isOptionalText(c.note) && isDate(c.correctedAt);
    if (!ok) return 'has a malformed correction';
  }
  return undefined;
}

/**
 * Why one grade from outside this computer (a backup, or another computer's sync file) can't be used, or undefined
 * when it can.
 */
export function revisionProblem(r: unknown): string | undefined {
  if (!isObject(r)) return 'is not an object';
  if (typeof r.id !== 'string' || !r.id.trim()) return 'has no id';
  if (!isDate(r.createdAt)) return 'has no valid createdAt date';
  if (r.updatedAt !== undefined && !isDate(r.updatedAt)) return 'has no valid updatedAt date';
  if (!isNumber(r.totalScore) || !isNumber(r.maxScore)) return 'needs numeric totalScore and maxScore';
  if (!CONFIDENCES.includes(r.confidence)) return 'needs confidence High, Medium or Low';
  if (r.subject !== undefined && !SUBJECTS.includes(r.subject)) return `has an unknown subject "${r.subject}"`;
  if (!Array.isArray(r.tasks) || !r.tasks.every(isObject)) return 'needs a tasks list';
  for (const t of r.tasks) {
    if (typeof t.taskId !== 'string') return 'has a task without a taskId';
    if (!isNumber(t.score) || !isNumber(t.maxScore)) return 'has a task without numeric score and maxScore';
  }
  if (r.attempts !== undefined) {
    const ok =
      Array.isArray(r.attempts) &&
      r.attempts.every(
        (a: unknown) =>
          isObject(a) &&
          typeof a.createdAt === 'string' &&
          isNumber(a.totalScore) &&
          isNumber(a.maxScore) &&
          (a.costUsd === undefined || isNumber(a.costUsd))
      );
    if (!ok) return 'has malformed attempts';
  }
  return displayProblem(r);
}

/** How a message names the grade at `index` (from 0) of a list: "Grade 3 (rev_…)", or "Grade 3" without a text id. */
export function gradeLabel(r: unknown, index: number): string {
  return `Grade ${index + 1}${isObject(r) && typeof r.id === 'string' ? ` (${r.id.slice(0, 60)})` : ''}`;
}
