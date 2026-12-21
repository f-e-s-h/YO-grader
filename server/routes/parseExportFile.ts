import type { RevisionGradingResult } from '@contract/types';
import { gradeLabel, isObject, revisionProblem } from '../revisionCheck';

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
    const label = gradeLabel(r, i);
    if (problem) return `${label} ${problem}. Nothing was imported.`;
    if (ids.has(r.id)) return `${label} has the same id as an earlier grade in the file. Nothing was imported.`;
    ids.add(r.id);
  }
  return body.revisions as RevisionGradingResult[];
}
