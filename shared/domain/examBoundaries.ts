/**
 * T20: the grade boundaries (pisterajat) of past exams, and what the graded tasks would give in an exam.
 *
 * Copied from YTL's published lists on 28 December 2026, one page per sitting:
 * https://www.ylioppilastutkinto.fi/fi/tutkinnon-suorittaminen/pisterajat
 *
 * YTL sets the boundaries after each sitting, so a projection is only ever an estimate. Add a row per subject twice a
 * year, from YTL's page and never by guessing.
 */
import type { RevisionGradingResult } from '@contract/types';
import { latestGradePerTask } from './attempts';

/** An exam of its own: long and short math have their own boundaries. */
export type ExamSubject = 'mathLong' | 'mathShort' | 'physics' | 'chemistry';
export const EXAM_SUBJECTS: readonly ExamSubject[] = ['mathLong', 'mathShort', 'physics', 'chemistry'];

export type ExamSeason = 'spring' | 'fall';

/** The passing grades, best first. Under the last one's limit the exam is failed (I). */
export const EXAM_GRADES = ['L', 'E', 'M', 'C', 'B', 'A'] as const;
export type PassingGrade = (typeof EXAM_GRADES)[number];
export type ExamGrade = PassingGrade | 'I';

/** The points of a whole exam, the same in all four subjects. */
export const EXAM_MAX_POINTS = 120;

/** A projection needs at least this many graded tasks. */
export const PROJECTION_MIN_TASKS = 5;

/** The lowest points of L, E, M, C, B and A. */
type Limits = readonly [number, number, number, number, number, number];

/** Per subject and sitting: year + K (kevät, spring) or S (syksy, fall). */
export const EXAM_BOUNDARIES: Record<ExamSubject, Readonly<Record<string, Limits>>> = {
  mathLong: {
    '2023K': [81, 63, 50, 37, 24, 15],
    '2023S': [90, 73, 56, 40, 30, 20],
    '2024K': [89, 71, 57, 43, 31, 20],
    '2024S': [93, 67, 46, 30, 17, 12],
    '2025K': [102, 82, 63, 46, 33, 23],
    '2025S': [85, 65, 48, 34, 22, 14],
    '2026K': [95, 74, 59, 44, 30, 19],
    '2026S': [89, 73, 47, 31, 21, 13],
  },
  mathShort: {
    '2023K': [99, 81, 65, 47, 31, 18],
    '2023S': [96, 82, 68, 51, 36, 23],
    '2024K': [103, 85, 67, 50, 36, 22],
    '2024S': [94, 76, 60, 43, 27, 14],
    '2025K': [100, 80, 62, 43, 27, 15],
    '2025S': [88, 71, 54, 41, 28, 17],
    '2026K': [92, 77, 64, 48, 31, 17],
    '2026S': [90, 68, 51, 33, 20, 12],
  },
  physics: {
    '2023K': [81, 61, 47, 35, 26, 19],
    '2023S': [86, 64, 45, 30, 20, 15],
    '2024K': [89, 69, 52, 37, 26, 17],
    '2024S': [85, 63, 44, 28, 18, 13],
    '2025K': [93, 72, 53, 38, 25, 16],
    '2025S': [86, 65, 49, 32, 20, 12],
    '2026K': [91, 71, 54, 40, 29, 20],
    '2026S': [88, 68, 54, 38, 24, 17],
  },
  chemistry: {
    '2023K': [99, 77, 54, 34, 22, 15],
    '2023S': [99, 76, 57, 39, 27, 18],
    '2024K': [101, 81, 65, 45, 30, 20],
    '2024S': [103, 82, 63, 47, 31, 22],
    '2025K': [96, 77, 61, 46, 29, 20],
    '2025S': [105, 89, 73, 53, 34, 20],
    '2026K': [101, 81, 61, 40, 24, 14],
    '2026S': [101, 80, 61, 40, 26, 16],
  },
};

export interface AverageBoundaries {
  /** The sittings averaged, oldest first: ["2024K", "2025K", "2026K"]. */
  sittings: string[];
  /** The lowest points of each grade, rounded to whole points. */
  limits: Record<PassingGrade, number>;
}

/** The mean boundaries of the newest `count` sittings of a season; null without any. */
export function averageBoundaries(subject: ExamSubject, season: ExamSeason, count = 3): AverageBoundaries | null {
  const table = EXAM_BOUNDARIES[subject];
  const suffix = season === 'spring' ? 'K' : 'S';
  const sittings = Object.keys(table)
    .filter((sitting) => sitting.endsWith(suffix))
    .sort()
    .slice(-count);
  if (sittings.length === 0) return null;
  const mean = (i: number) => Math.round(sittings.reduce((sum, s) => sum + table[s][i], 0) / sittings.length);
  const limits = Object.fromEntries(EXAM_GRADES.map((grade, i) => [grade, mean(i)])) as Record<PassingGrade, number>;
  return { sittings, limits };
}

/** Which exam a grade belongs to; undefined for a math grade that doesn't say long or short. */
export function examSubjectOf(grade: RevisionGradingResult): ExamSubject | undefined {
  const subject = grade.subject || 'math';
  if (subject !== 'math') return subject;
  const level = grade.examKey?.match(/^valkolakki:matematiikka-(pitka|lyhyt)\//)?.[1] ?? grade.submission?.mathLevel;
  return level === 'pitka' ? 'mathLong' : level === 'lyhyt' ? 'mathShort' : undefined;
}

export interface ExamProjection {
  grade: ExamGrade;
  /** The share of points earned on the graded tasks, scaled to a whole exam and rounded. */
  points: number;
  maxPoints: number;
  /** How many graded tasks it rests on. */
  tasks: number;
}

/**
 * What the graded tasks would give in a whole exam: each task's newest grade, with corrected points. A task left
 * untouched doesn't count. Null under `PROJECTION_MIN_TASKS` tasks, or without boundaries.
 */
export function projectExam(
  grades: RevisionGradingResult[],
  subject: ExamSubject,
  boundaries: AverageBoundaries | null
): ExamProjection | null {
  if (!boundaries) return null;
  let earned = 0;
  let max = 0;
  let tasks = 0;
  for (const grade of latestGradePerTask(grades)) {
    if (examSubjectOf(grade) !== subject) continue;
    for (const task of grade.tasks ?? []) {
      if (task.status === 'not_attempted' && task.score === 0) continue;
      if (!(task.maxScore > 0) || !Number.isFinite(task.score)) continue;
      earned += Math.min(task.maxScore, Math.max(0, task.score));
      max += task.maxScore;
      tasks += 1;
    }
  }
  if (tasks < PROJECTION_MIN_TASKS) return null;
  const points = Math.round((earned / max) * EXAM_MAX_POINTS);
  const grade = EXAM_GRADES.find((g) => points >= boundaries.limits[g]) ?? 'I';
  return { grade, points, maxPoints: EXAM_MAX_POINTS, tasks };
}

/** The season of the next exams. They are in March and September, so the choice turns at the start of April and October. */
export function nextSeason(now: Date): ExamSeason {
  const month = now.getMonth();
  return month >= 3 && month < 9 ? 'fall' : 'spring';
}
