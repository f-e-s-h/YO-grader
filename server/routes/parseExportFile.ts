import type { RevisionGradingResult } from '@contract/types';
import { SUBJECTS } from '@domain/skills';

const CONFIDENCES = ['High', 'Medium', 'Low'];

const isObject = (value: unknown): value is Record<string, any> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const isNumber = (value: unknown) => typeof value === 'number' && Number.isFinite(value);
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
      (g.durationMs === undefined || isNumber(g.durationMs));
    if (!ok) return 'has a malformed grader';
  }
  return undefined;
}

/** Why one grade of a backup can't be imported, or undefined when it can. */
function revisionProblem(r: unknown): string | undefined {
  if (!isObject(r)) return 'is not an object';
  if (typeof r.id !== 'string' || !r.id.trim()) return 'has no id';
  if (typeof r.createdAt !== 'string' || Number.isNaN(new Date(r.createdAt).getTime())) {
    return 'has no valid createdAt date';
  }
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
        (a: unknown) => isObject(a) && typeof a.createdAt === 'string' && isNumber(a.totalScore) && isNumber(a.maxScore)
      );
    if (!ok) return 'has malformed attempts';
  }
  return displayProblem(r);
}

/**
 * T9: validates the body of `POST /api/import` (an `ExportFile`). Returns its grades, or a message for a 400;
 * one bad grade rejects the whole file, so nothing is half-imported.
 */
export function parseExportFile(body: unknown): RevisionGradingResult[] | string {
  if (!isObject(body)) return 'The backup must be a YO Grader export file (a JSON object).';
  if (body.version !== 1) {
    return `Unsupported backup version ${JSON.stringify(body.version ?? null)}: this YO Grader reads version 1.`;
  }
  if (!Array.isArray(body.revisions)) return 'The backup has no revisions list.';
  const ids = new Set<string>();
  for (let i = 0; i < body.revisions.length; i++) {
    const r = body.revisions[i];
    const problem = revisionProblem(r);
    const label = `Grade ${i + 1}${isObject(r) && typeof r.id === 'string' ? ` (${r.id.slice(0, 60)})` : ''}`;
    if (problem) return `${label} ${problem}. Nothing was imported.`;
    if (ids.has(r.id)) return `${label} has the same id as an earlier grade in the file. Nothing was imported.`;
    ids.add(r.id);
  }
  return body.revisions as RevisionGradingResult[];
}
