/**
 * Regrades and attempts (T2). A regrade of a Valkolakki task replaces the saved grade; the server keeps the
 * replaced grades' scores in `attempts` (oldest first). Skills and progress count only the latest grade.
 */
import type { RevisionAttempt, RevisionGradingResult } from '@contract/types';
import { effectiveGrade, effectiveScore } from './correction';
import { formatPoints } from './grades';

const isScore = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

/**
 * Every attempt at a grade's task, the current grade included, oldest first: the earlier attempts from
 * `revision.attempts` (malformed entries skipped, sorted by `createdAt`; an entry without a valid date keeps its
 * place), then the current grade as the last item, with its corrected score (T13). A grade without `attempts` gives one item.
 */
export function attemptHistory(revision: RevisionGradingResult): RevisionAttempt[] {
  const earlier = (Array.isArray(revision.attempts) ? revision.attempts : [])
    .filter((a) => a && isScore(a.totalScore) && isScore(a.maxScore))
    .map((a, index) => ({ a, index, ms: Date.parse(a.createdAt) }));
  earlier.sort((x, y) =>
    Number.isFinite(x.ms) && Number.isFinite(y.ms) && x.ms !== y.ms ? x.ms - y.ms : x.index - y.index
  );
  return [
    ...earlier.map(({ a }) => ({
      createdAt: a.createdAt,
      totalScore: a.totalScore,
      maxScore: a.maxScore,
      ...(typeof a.answerChanged === 'boolean' ? { answerChanged: a.answerChanged } : {}),
    })),
    { createdAt: revision.createdAt, totalScore: effectiveScore(revision), maxScore: revision.maxScore },
  ];
}

/**
 * T22: when the student wrote the answer a grade is for, as far as the grades tell: grading the same answer again
 * (`answerChanged: false`) is not practice, so it keeps the date of that answer's first grade.
 */
export function answeredAt(revision: RevisionGradingResult): string {
  const history = attemptHistory(revision);
  let i = history.length - 1;
  while (i > 0 && history[i - 1].answerChanged === false) i--;
  return history[i].createdAt;
}

/**
 * The attempt line for a grade, e.g. "4 → 7 → 9 p" (Finnish decimal comma, `formatPoints`), or "9 p" for a
 * grade without earlier attempts. The number of attempts is `attemptHistory(revision).length`.
 */
export function attemptSummary(revision: RevisionGradingResult): string {
  return `${attemptHistory(revision)
    .map((a) => formatPoints(a.totalScore))
    .join(' → ')} p`;
}

/** The key two grades of the same Valkolakki task share (the server's rule for a regrade); undefined otherwise. */
export function valkolakkiTaskKey(grade: RevisionGradingResult): string | undefined {
  const taskId = grade.tasks?.[0]?.taskId;
  return grade.source === 'valkolakki' && grade.examKey && taskId ? `${grade.examKey}#${taskId}` : undefined;
}

/**
 * The grades with only the newest grade of each Valkolakki task (by `createdAt`; on a tie, the first one in the
 * input). The server already replaces a task's grade on regrade, but duplicates can still reach the app, e.g. two
 * backups merged by id (T9) or a file saved before Round 1. Other grades are all kept; the input order is kept.
 * Each one comes with its corrected score (T13, `effectiveGrade`), so everything counted from this list uses it.
 */
export function latestGradePerTask(grades: RevisionGradingResult[]): RevisionGradingResult[] {
  const newest = new Map<string, RevisionGradingResult>();
  const time = (g: RevisionGradingResult) => {
    const ms = Date.parse(g.createdAt);
    return Number.isFinite(ms) ? ms : -Infinity;
  };
  for (const grade of grades) {
    const key = valkolakkiTaskKey(grade);
    if (!key) continue;
    const current = newest.get(key);
    if (!current || time(grade) > time(current)) newest.set(key, grade);
  }
  return grades
    .filter((grade) => {
      const key = valkolakkiTaskKey(grade);
      return !key || newest.get(key) === grade;
    })
    .map(effectiveGrade);
}
