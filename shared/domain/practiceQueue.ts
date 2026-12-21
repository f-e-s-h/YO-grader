/**
 * The practice queue: what to practise next, most needed first (the app's home page). Built from the saved grades
 * only, with the same counting rules as the Skills page (each task once, its latest grade: latestGradePerTask).
 *
 * Three kinds of item:
 *
 * - `retry`: a task whose latest grade is below `PRACTICE_RULE.retryBelow` %. Do it again on Valkolakki.
 * - `check`: such a task (or any grade that lost points) graded with Low confidence. Read the grade first: the
 *   model was unsure, so the points may be wrong.
 * - `skill`: a skill whose average is below `SKILL_THRESHOLDS.weakBelow` % over two or more tasks. Pick a new
 *   task for it. A weak skill seen in one task only is shown through that task's `retry` item instead.
 *
 * `need` (0–100) orders the queue: 100 − the task's percentage for `retry` and `check`, 100 − the skill's average
 * for `skill`. Ties go to the newer grade.
 */
import type { RevisionGradingResult, SkillStat, Subject } from '@contract/types';
import { latestGradePerTask } from './attempts';
import { valkolakkiExamUrl } from './grades';
import { SKILL_THRESHOLDS, computeSkillStatistics } from './skillStats';

export const PRACTICE_RULE = {
  /** A task below this percentage is worth doing again. */
  retryBelow: SKILL_THRESHOLDS.masteredFrom,
  /** A task at or above this percentage counts as mastered (the home page's Mastered list). */
  masteredFrom: 90,
} as const;

export type PracticeItemKind = 'retry' | 'check' | 'skill';

export interface PracticeItem {
  kind: PracticeItemKind;
  /** Stable across reloads, for list keys and animations: `retry:<grade id>`, `check:<grade id>`, `skill:<subject>:<skill>`. */
  id: string;
  subject: Subject;
  /** 0–100, higher first. */
  need: number;
  /** `retry` / `check`: the task's latest grade. `skill`: the skill's newest graded task. */
  grade?: RevisionGradingResult;
  /** `retry` / `check`: the task's weakest skill, when the task has one. `skill`: the skill itself. */
  skill?: SkillStat;
  /** Where to practise: the task's exam on Valkolakki (`retry`), when the grade has an exam key. */
  url?: string;
}

const percentage = (grade: RevisionGradingResult) =>
  grade.maxScore > 0 ? Math.min(100, Math.max(0, (grade.totalScore / grade.maxScore) * 100)) : NaN;

const time = (grade?: RevisionGradingResult) => {
  const ms = grade ? Date.parse(grade.createdAt) : NaN;
  return Number.isFinite(ms) ? ms : -Infinity;
};

const subjectOf = (grade: RevisionGradingResult): Subject => grade.subject || 'math';

/** The grade id a skill's evidence item points to (`<grade id>_task_<task id>`, see computeSkillStatistics). */
const evidenceGradeId = (id: string) => {
  const cut = id.lastIndexOf('_task_');
  return cut >= 0 ? id.slice(0, cut) : id;
};

/** Every item, most needed first. The home page shows the first few. */
export function practiceQueue(grades: RevisionGradingResult[]): PracticeItem[] {
  const latest = latestGradePerTask(grades).filter((g) => Number.isFinite(percentage(g)));
  const byId = new Map(latest.map((g) => [g.id, g]));
  const stats = new Map(computeSkillStatistics(grades, 'all').map((s) => [`${s.subject}:${s.skill}`, s]));

  const weakestSkill = (grade: RevisionGradingResult): SkillStat | undefined => {
    let weakest: SkillStat | undefined;
    for (const task of grade.tasks || []) {
      for (const tag of task.skills || []) {
        const stat = tag?.skill ? stats.get(`${subjectOf(grade)}:${tag.skill}`) : undefined;
        if (stat && (!weakest || stat.averagePerformance < weakest.averagePerformance)) weakest = stat;
      }
    }
    return weakest;
  };

  const items: PracticeItem[] = [];
  const absorbed = new Set<string>();

  // Weak skills seen in two or more tasks: one item for the skill, which takes the place of those tasks' retries.
  for (const stat of stats.values()) {
    if (stat.averagePerformance >= SKILL_THRESHOLDS.weakBelow || stat.observations < 2) continue;
    const evidence = stat.recentEvidences.map((e) => byId.get(evidenceGradeId(e.id))).filter((g) => g !== undefined);
    const newest = evidence.reduce<RevisionGradingResult | undefined>((a, g) => (time(g) > time(a) ? g : a), undefined);
    for (const g of evidence) if (weakestSkill(g) === stat) absorbed.add(g.id);
    items.push({
      kind: 'skill',
      id: `skill:${stat.subject}:${stat.skill}`,
      subject: stat.subject,
      need: round1(100 - stat.averagePerformance),
      grade: newest,
      skill: stat,
    });
  }

  for (const grade of latest) {
    const pct = percentage(grade);
    const lowConfidence = grade.confidence === 'Low' && pct < 100;
    if (!lowConfidence && (pct >= PRACTICE_RULE.retryBelow || absorbed.has(grade.id))) continue;
    const kind: PracticeItemKind = lowConfidence ? 'check' : 'retry';
    items.push({
      kind,
      id: `${kind}:${grade.id}`,
      subject: subjectOf(grade),
      need: round1(100 - pct),
      grade,
      skill: weakestSkill(grade),
      url: valkolakkiExamUrl(grade.examKey),
    });
  }

  return items.sort((a, b) => b.need - a.need || time(b.grade) - time(a.grade) || a.id.localeCompare(b.id));
}

/** Tasks whose latest grade is at least `PRACTICE_RULE.masteredFrom` %, newest first. */
export function masteredTasks(grades: RevisionGradingResult[]): RevisionGradingResult[] {
  return latestGradePerTask(grades)
    .filter((g) => percentage(g) >= PRACTICE_RULE.masteredFrom)
    .sort((a, b) => time(b) - time(a));
}

/** The grades newest first (the home page's Recently graded list); grades without a valid date go last. */
export function newestGrades(grades: RevisionGradingResult[]): RevisionGradingResult[] {
  return [...grades].sort((a, b) => time(b) - time(a));
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}
