/** S8: where the points go, by error type (T4). */
import type { ErrorClass, RevisionGradingResult, Subject } from '@contract/types';
import { answeredAt, latestGradePerTask } from './attempts';
import { toErrorClass } from './errorClasses';

export interface LostPoints {
  errorClass: Exclude<ErrorClass, 'None'>;
  /** Tasks whose main error was this one. */
  tasks: number;
  pointsLost: number;
  /** Of all the points lost, 0–100, rounded. */
  percent: number;
}

/**
 * The points lost per error type, most first. Each task counts once, with its newest grade and corrected points, and all
 * its lost points go to its one error type. A task that lost points without an error type is `other`; one left untouched
 * doesn't count. `since` leaves out tasks answered before it.
 */
export function pointsLostByErrorClass(
  grades: RevisionGradingResult[],
  subject: Subject | 'all' = 'all',
  since?: Date
): LostPoints[] {
  const byClass = new Map<LostPoints['errorClass'], { tasks: number; pointsLost: number }>();
  let total = 0;
  for (const grade of latestGradePerTask(grades)) {
    if (subject !== 'all' && (grade.subject || 'math') !== subject) continue;
    if (since && !(Date.parse(answeredAt(grade)) >= since.getTime())) continue;
    for (const task of grade.tasks ?? []) {
      if (task.status === 'not_attempted' && task.score === 0) continue;
      const lost = task.maxScore - Math.max(0, task.score);
      if (!(lost > 0)) continue;
      const found = toErrorClass(task.errorClassification);
      const errorClass = found === 'None' ? 'other' : found;
      const row = byClass.get(errorClass) ?? { tasks: 0, pointsLost: 0 };
      byClass.set(errorClass, { tasks: row.tasks + 1, pointsLost: row.pointsLost + lost });
      total += lost;
    }
  }
  return [...byClass]
    .map(([errorClass, row]) => ({ errorClass, ...row, percent: Math.round((row.pointsLost / total) * 100) }))
    .sort((a, b) => b.pointsLost - a.pointsLost || b.tasks - a.tasks);
}
