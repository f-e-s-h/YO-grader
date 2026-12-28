/**
 * Progress over time (T7): the per-subject progress line and the per-skill trend arrows. Pure functions of the
 * saved grades; no clock unless the caller passes `now`.
 */
import type { ProgressPoint, RevisionGradingResult, SkillTrend, Subject, SubjectProgress } from '@contract/types';
import { answeredAt, latestGradePerTask } from './attempts';
import { skillScoreForTask } from './skillStats';
import { SKILLS_BY_SUBJECT, SUBJECTS } from './skills';

/** How many points (this one and the ones before it) a point's `rollingAverage` is the mean of. */
export const PROGRESS_ROLLING_WINDOW = 5;

/**
 * The rule for a skill's trend direction: the mean of the skill's points in the last `windowDays` is compared
 * with the mean in the `windowDays` before that. Each window needs `minPointsPerWindow` points and the means
 * must differ by at least `minChange` percentage points for `up` or `down`; otherwise `flat`.
 */
export const TREND_RULE = { windowDays: 30, minPointsPerWindow: 2, minChange: 10 } as const;

const DAY_MS = 24 * 60 * 60 * 1000;

interface RawPoint {
  ms: number;
  date: string;
  percentage: number;
  revisionId: string;
  order: number;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Sorts oldest first (stable for equal dates) and adds the rolling average over `PROGRESS_ROLLING_WINDOW`. */
function toProgressPoints(raw: RawPoint[]): ProgressPoint[] {
  const sorted = [...raw].sort((a, b) => a.ms - b.ms || a.order - b.order);
  return sorted.map((p, i) => {
    const window = sorted.slice(Math.max(0, i - PROGRESS_ROLLING_WINDOW + 1), i + 1);
    const mean = window.reduce((sum, w) => sum + w.percentage, 0) / window.length;
    return { date: p.date, percentage: round1(p.percentage), rollingAverage: round1(mean), revisionId: p.revisionId };
  });
}

/**
 * Walks the counted tasks of the grades in the subject filter: only the newest grade of each Valkolakki task
 * (`latestGradePerTask`, never `attempts`), no untouched `not_attempted` task, no grade without a valid date.
 * Percentages as in `computeSkillStatistics`: score / maxScore (task's, else the grade's, else 6), clamped 0–100.
 */
function forEachCountedTask(
  grades: RevisionGradingResult[],
  subjectFilter: Subject | 'all',
  visit: (
    grade: RevisionGradingResult,
    subject: Subject,
    task: RevisionGradingResult['tasks'][number],
    percentage: number,
    ms: number,
    date: string
  ) => void
): void {
  for (const grade of latestGradePerTask(grades)) {
    const subject = grade.subject || 'math';
    if (subjectFilter !== 'all' && subject !== subjectFilter) continue;
    const date = answeredAt(grade);
    const ms = Date.parse(date);
    if (!Number.isFinite(ms)) continue;
    for (const task of grade.tasks || []) {
      if (task.status === 'not_attempted' && task.score === 0) continue;
      const maxScore = task.maxScore > 0 ? task.maxScore : grade.maxScore > 0 ? grade.maxScore : 6;
      const percentage = Math.min(100, Math.max(0, (task.score / maxScore) * 100));
      if (!Number.isFinite(percentage)) continue;
      visit(grade, subject, task, percentage, ms, date);
    }
  }
}

/**
 * The progress line of one subject, or of all subjects together: one point per graded task, oldest first.
 * `percentage` is the task's own result (rounded to 0.1), `rollingAverage` the mean of it and up to 4 points before
 * it, and `revisionId` the grade's id. Regrades count once (the newest grade); a grade's `attempts` never count.
 * An older multi-task grade gives one point per task, all with that grade's date and id.
 */
export function progressSeries(grades: RevisionGradingResult[], subject: Subject | 'all' = 'all'): ProgressPoint[] {
  const raw: RawPoint[] = [];
  forEachCountedTask(grades, subject, (grade, _subject, _task, percentage, ms, date) => {
    raw.push({ ms, date, percentage, revisionId: grade.id, order: raw.length });
  });
  return toProgressPoints(raw);
}

/** `progressSeries` for each subject, in `SUBJECTS` order; a subject without grades has no points. */
export function subjectProgress(grades: RevisionGradingResult[]): SubjectProgress[] {
  return SUBJECTS.map((subject) => ({ subject, points: progressSeries(grades, subject) }));
}

/**
 * A `SkillTrend` with the numbers behind its direction, for a tooltip such as "last 30 days 72 % (3 tasks),
 * 30 days before 58 % (2 tasks)". The means are null for a window without points.
 */
export interface SkillTrendDetail extends SkillTrend {
  recentAverage: number | null;
  recentCount: number;
  previousAverage: number | null;
  previousCount: number;
}

/**
 * Each skill's trend, one item per skill of the subject (or of every subject, in `SUBJECTS` and skill order), like
 * the rows of `computeSkillStatistics`.
 *
 * - `points`: every task tagged with the skill, oldest first; `percentage` is the skill's score for that task
 *   (`skillScoreForTask`, the same score the Skills averages use) and `rollingAverage` the mean over 5.
 * - `direction`, by `TREND_RULE`, relative to `now` (default: the newest graded task in the subject filter, so the
 *   result needs no clock): the mean of the skill's points in (now − 30 d, now] against (now − 60 d, now − 30 d].
 *   `insufficient_data` when either window has no points; `flat` when either has fewer than 2 or the means differ by
 *   less than 10 percentage points; else `up` or `down`.
 * - `change`: the last rolling average minus the first (contract), rounded to 0.1; 0 when `insufficient_data`. It
 *   spans all of `points`, so use `direction` (not the sign of `change`) for the arrow.
 */
export function computeSkillTrends(
  grades: RevisionGradingResult[],
  subject: Subject | 'all' = 'all',
  now?: Date | number | string
): SkillTrendDetail[] {
  const subjects: readonly Subject[] = subject === 'all' ? SUBJECTS : [subject];
  const bySkill = new Map<string, RawPoint[]>();
  let newestMs = -Infinity;
  let order = 0;

  forEachCountedTask(grades, subject, (grade, taskSubject, task, percentage, ms, date) => {
    newestMs = Math.max(newestMs, ms);
    const seen = new Set<string>();
    for (const tag of task.skills || []) {
      if (!tag?.skill || seen.has(tag.skill)) continue;
      seen.add(tag.skill);
      const key = `${taskSubject}:${tag.skill}`;
      let list = bySkill.get(key);
      if (!list) bySkill.set(key, (list = []));
      list.push({
        ms,
        date,
        percentage: skillScoreForTask(percentage, tag.performance),
        revisionId: grade.id,
        order: order++,
      });
    }
  });

  const given = now === undefined ? NaN : new Date(now).getTime();
  const refMs = Number.isFinite(given) ? given : newestMs;
  const windowMs = TREND_RULE.windowDays * DAY_MS;

  return subjects.flatMap((s) =>
    SKILLS_BY_SUBJECT[s].map((skill): SkillTrendDetail => {
      const raw = bySkill.get(`${s}:${skill}`) || [];
      const points = toProgressPoints(raw);
      const recent = raw.filter((p) => p.ms <= refMs && p.ms > refMs - windowMs);
      const previous = raw.filter((p) => p.ms <= refMs - windowMs && p.ms > refMs - 2 * windowMs);
      const mean = (list: RawPoint[]) =>
        list.length > 0 ? round1(list.reduce((sum, p) => sum + p.percentage, 0) / list.length) : null;
      const recentAverage = mean(recent);
      const previousAverage = mean(previous);

      let direction: SkillTrend['direction'];
      if (recentAverage === null || previousAverage === null) direction = 'insufficient_data';
      else if (recent.length < TREND_RULE.minPointsPerWindow || previous.length < TREND_RULE.minPointsPerWindow)
        direction = 'flat';
      else if (recentAverage - previousAverage >= TREND_RULE.minChange) direction = 'up';
      else if (previousAverage - recentAverage >= TREND_RULE.minChange) direction = 'down';
      else direction = 'flat';

      const change =
        direction === 'insufficient_data' || points.length === 0
          ? 0
          : round1(points[points.length - 1].rollingAverage - points[0].rollingAverage);

      return {
        skill,
        subject: s,
        points,
        direction,
        change,
        recentAverage,
        recentCount: recent.length,
        previousAverage,
        previousCount: previous.length,
      };
    })
  );
}
