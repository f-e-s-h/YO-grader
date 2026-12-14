/**
 * Temporary stand-ins for exports the domain lane adds in Round 2 (see app/CLAUDE.md). Each one has the name the
 * domain export will have, so switching is an import change. Delete each one when the real export lands.
 *
 * TODO(after Round 2): import progressSeries and computeSkillTrends from @domain/<their module> (T7),
 * errorClassLabel (T4) and attemptHistory (T2) from @domain, then delete this file and its test.
 */
import {
  ERROR_CLASSES,
  ErrorClass,
  ProgressPoint,
  RevisionAttempt,
  RevisionGradingResult,
  SkillTrend,
  Subject,
  TrendDirection,
} from '@contract/types';
import { SKILLS_BY_SUBJECT, SUBJECTS } from '@domain/skills';
import { skillScoreForTask } from '@domain/skillStats';

/** How many points (this one and the ones before it) the rolling average covers. */
export const PROGRESS_WINDOW = 5;
/** Fewer points than this: the trend is `insufficient_data`. */
export const TREND_MIN_POINTS = 3;
/** A change smaller than this many percentage points is `flat`. */
export const TREND_FLAT_BELOW = 5;

const time = (iso: string) => new Date(iso).getTime();
const clampPercent = (value: number) => Math.min(100, Math.max(0, value));

interface RawPoint {
  date: string;
  percentage: number;
  revisionId?: string;
}

/** Adds the rolling average to points sorted oldest first. */
function withRollingAverage(raw: RawPoint[]): ProgressPoint[] {
  return raw.map((point, index) => {
    const window = raw.slice(Math.max(0, index - PROGRESS_WINDOW + 1), index + 1);
    const mean = window.reduce((sum, p) => sum + p.percentage, 0) / window.length;
    return { ...point, percentage: Math.round(point.percentage), rollingAverage: Math.round(mean) };
  });
}

function byDate(a: RawPoint, b: RawPoint): number {
  return time(a.date) - time(b.date);
}

/**
 * T7 stand-in: a subject's progress line, one point per grade (its total percentage), oldest first. Grades with no
 * valid date or no maximum score are left out. Grades without a subject are math, as in @domain/skillStats.
 */
export function progressSeries(grades: RevisionGradingResult[], subject: Subject): ProgressPoint[] {
  const raw: RawPoint[] = grades
    .filter((g) => (g.subject || 'math') === subject && g.maxScore > 0 && Number.isFinite(time(g.createdAt)))
    .map((g) => ({ date: g.createdAt, percentage: clampPercent((g.totalScore / g.maxScore) * 100), revisionId: g.id }))
    .sort(byDate);
  return withRollingAverage(raw);
}

function direction(points: ProgressPoint[]): { direction: TrendDirection; change: number } {
  if (points.length < TREND_MIN_POINTS) return { direction: 'insufficient_data', change: 0 };
  const change = points[points.length - 1].rollingAverage - points[0].rollingAverage;
  if (Math.abs(change) < TREND_FLAT_BELOW) return { direction: 'flat', change };
  return { direction: change > 0 ? 'up' : 'down', change };
}

/**
 * T7 stand-in: how each skill of the subject(s) has changed. A point per task tagged with the skill, scored like
 * the skill statistics (skillScoreForTask); the direction compares the last rolling average with the first.
 */
export function computeSkillTrends(
  grades: RevisionGradingResult[],
  subjectFilter: Subject | 'all' = 'all'
): SkillTrend[] {
  const subjects: readonly Subject[] = subjectFilter === 'all' ? SUBJECTS : [subjectFilter];
  const bySkill = new Map<string, RawPoint[]>();

  for (const grade of grades) {
    const subject = grade.subject || 'math';
    if (!subjects.includes(subject) || !Number.isFinite(time(grade.createdAt))) continue;
    for (const task of grade.tasks || []) {
      if (task.status === 'not_attempted' && task.score === 0) continue;
      const maxScore = task.maxScore > 0 ? task.maxScore : grade.maxScore > 0 ? grade.maxScore : 6;
      const percentage = clampPercent((task.score / maxScore) * 100);
      const seen = new Set<string>();
      for (const tag of task.skills || []) {
        if (!tag?.skill || seen.has(tag.skill)) continue;
        seen.add(tag.skill);
        const key = `${subject}:${tag.skill}`;
        let list = bySkill.get(key);
        if (!list) bySkill.set(key, (list = []));
        list.push({
          date: grade.createdAt,
          percentage: skillScoreForTask(percentage, tag.performance),
          revisionId: grade.id,
        });
      }
    }
  }

  return subjects.flatMap((subject) =>
    SKILLS_BY_SUBJECT[subject].map((skill): SkillTrend => {
      const points = withRollingAverage((bySkill.get(`${subject}:${skill}`) || []).sort(byDate));
      return { skill, subject, points, ...direction(points) };
    })
  );
}

const ERROR_CLASS_LABELS: Record<'fi' | 'en', Record<ErrorClass, string>> = {
  fi: {
    None: 'Ei virhettä',
    calculation_error: 'Laskuvirhe',
    conceptual_error: 'Käsitevirhe',
    notation_error: 'Merkintävirhe',
    missing_justification: 'Perustelu puuttuu',
    incomplete: 'Kesken jäänyt',
    precision_error: 'Tarkkuusvirhe',
    units_error: 'Yksikkövirhe',
    reasoning_error: 'Päättelyvirhe',
    other: 'Muu virhe',
  },
  en: {
    None: 'No error',
    calculation_error: 'Calculation error',
    conceptual_error: 'Conceptual error',
    notation_error: 'Notation error',
    missing_justification: 'Missing justification',
    incomplete: 'Incomplete',
    precision_error: 'Precision error',
    units_error: 'Units error',
    reasoning_error: 'Reasoning error',
    other: 'Other error',
  },
};

/** The `ErrorClass` a stored value means, or null. Accepts old spellings such as "Calculation Error". */
export function toErrorClass(value: string): ErrorClass | null {
  const exact = ERROR_CLASSES.find((c) => c === value);
  if (exact) return exact;
  const key = value
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  if (key === 'none') return 'None';
  return ERROR_CLASSES.find((c) => c === key) ?? null;
}

/**
 * T4 stand-in: a human label for `errorClassification`. Grades saved before Round 2 may hold any string: one that
 * isn't an `ErrorClass` is shown as written, with underscores as spaces, rather than as "other".
 */
export function errorClassLabel(value: string, language: 'fi' | 'en'): string {
  const errorClass = toErrorClass(value);
  if (errorClass) return ERROR_CLASS_LABELS[language][errorClass];
  const text = value.replace(/_/g, ' ').trim();
  return text.charAt(0).toLocaleUpperCase(language) + text.slice(1);
}

/** T2 stand-in: every grade of the task, oldest first: the earlier `attempts` and then this grade. */
export function attemptHistory(grade: RevisionGradingResult): RevisionAttempt[] {
  const earlier = [...(grade.attempts || [])].sort((a, b) => time(a.createdAt) - time(b.createdAt));
  return [...earlier, { createdAt: grade.createdAt, totalScore: grade.totalScore, maxScore: grade.maxScore }];
}
