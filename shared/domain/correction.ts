/**
 * T13: grades the student corrected. The model's own score stays on the grade (`totalScore`), and `correction` holds
 * the right one. Everything that shows or counts a score goes through this file.
 */
import type { RevisionGradingResult } from '@contract/types';

const isScore = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

export function isCorrected(grade: RevisionGradingResult): boolean {
  return isScore(grade.correction?.totalScore);
}

/** The score that counts: the student's correction, kept between 0 and the maximum, else the model's. */
export function effectiveScore(grade: RevisionGradingResult): number {
  if (!isCorrected(grade)) return grade.totalScore;
  return Math.max(0, Math.min(grade.maxScore, grade.correction!.totalScore));
}

/**
 * The grade as it counts in skills, progress and practice: with the corrected score as its own score, and `correction`
 * gone so it can't be applied twice. What the model concluded from its wrong score goes too:
 *
 * - how well each skill went (the points alone decide then, see `skillScoreForTask`);
 * - an error type when no points were lost;
 * - its doubt, since the student has settled the score.
 *
 * A grade without a correction is returned as it is.
 */
export function effectiveGrade(grade: RevisionGradingResult): RevisionGradingResult {
  if (!isCorrected(grade)) return grade;
  const { correction: _applied, ...rest } = grade;
  const totalScore = effectiveScore(grade);
  // Only grades of one task can be corrected; the server refuses others.
  const tasks = (grade.tasks ?? []).map((task) => ({
    ...task,
    score: totalScore,
    skills: (task.skills ?? []).map((tag) => ({ ...tag, performance: undefined as never })),
    ...(totalScore >= grade.maxScore ? { errorClassification: 'None' } : {}),
  }));
  return { ...rest, totalScore, confidence: 'High', tasks };
}
