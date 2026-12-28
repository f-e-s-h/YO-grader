import {
  RevisionGradingResult,
  SkillStat,
  Subject,
  ConfidenceLevel,
  SkillEvidenceItem,
  TaskSkill,
} from '@contract/types';
import { answeredAt, latestGradePerTask } from './attempts';
import { SKILLS_BY_SUBJECT, SUBJECTS } from './skills';

export function calculateConfidence(observations: number): ConfidenceLevel {
  if (observations <= 2) return 'Low';
  if (observations <= 5) return 'Medium';
  return 'High';
}

/**
 * The one rule for a skill's status (S3), shared by the rows, the filters and the summary cards:
 *
 * - fewer than `minEvidence` tasks: not enough evidence, whatever the average;
 * - otherwise an average below `weakBelow` %: weak;
 * - otherwise: solid. From `masteredFrom` % a solid skill also counts as mastered (isSkillMastered).
 *
 * A skill at 65–69 % with enough evidence is solid but not yet mastered.
 */
export const SKILL_THRESHOLDS = { minEvidence: 3, weakBelow: 65, masteredFrom: 70 } as const;

/** A skill's statusType from its (weighted) average percentage and its number of tasks. */
export function classifySkill(averagePerformance: number, observations: number): SkillStat['statusType'] {
  if (observations < SKILL_THRESHOLDS.minEvidence) return 'insufficient_evidence';
  if (averagePerformance < SKILL_THRESHOLDS.weakBelow) return 'weak_performance';
  return 'solid_performance';
}

/** Whether a skill counts as mastered: enough evidence and an average of at least `masteredFrom` %. */
export function isSkillMastered(averagePerformance: number, observations: number): boolean {
  return (
    classifySkill(averagePerformance, observations) === 'solid_performance' &&
    averagePerformance >= SKILL_THRESHOLDS.masteredFrom
  );
}

/** Half-life of a task's weight in the skill average: a task 60 days older counts half as much. */
export const SKILL_RECENCY_HALF_LIFE_DAYS = 60;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * One task's score for one of its skills (S4), in percent: the task's percentage, moved into the
 * band of the skill's own tag. The model tags each skill of a task as strong, adequate or weak, so
 * a task can be lost on one skill and fine on another.
 *
 * - strong:   max(percentage, 80)
 * - adequate: percentage clamped to 40–80
 * - weak:     min(percentage, 40)
 * - no or unknown tag: the percentage as is
 */
export function skillScoreForTask(percentage: number, performance?: TaskSkill['performance'] | string): number {
  if (performance === 'strong') return Math.max(percentage, 80);
  if (performance === 'weak') return Math.min(percentage, 40);
  if (performance === 'adequate') return Math.min(80, Math.max(40, percentage));
  return percentage;
}

/**
 * A task's weight in a skill's average (S4): 0.5 ^ (age in days / 60), where the age is counted
 * from the newest task of that skill. Only the ratios between weights matter in a weighted
 * average, so the reference date does not change the result, and the function stays pure (no
 * clock). A task without a valid date counts as new (weight 1).
 */
export function recencyWeight(dateMs: number, newestMs: number): number {
  if (!Number.isFinite(dateMs) || !Number.isFinite(newestMs)) return 1;
  const ageDays = Math.max(0, newestMs - dateMs) / DAY_MS;
  return Math.pow(0.5, ageDays / SKILL_RECENCY_HALF_LIFE_DAYS);
}

interface SkillObservation {
  score: number;
  dateMs: number;
  evidence: SkillEvidenceItem;
}

/**
 * Per-skill performance across all graded answers.
 *
 * For every task tagged with a skill:
 *   score_i  = skillScoreForTask(task percentage, the skill's own tag)   (strong ≥ 80, weak ≤ 40, …)
 *   weight_i = 0.5 ^ ((newest date − date_i) / 60 days)                    (recencyWeight)
 * averagePerformance = round(Σ weight_i · score_i / Σ weight_i).
 *
 * observations is the raw number of tasks, statusType comes from classifySkill, and the evidence
 * list holds the tasks newest first, each with the task's own percentage and, as notes, the
 * pointsLostExplanation when the task lost points (else whatIsCorrect). The server sends every
 * task with canonical skill tags (an untagged older task gets an inferred one), so tags are
 * matched exactly; a task's repeated tag counts once, with its first performance.
 *
 * Each task counts once, with its latest grade only (T2): a grade's `attempts` are never counted, and of several
 * saved grades of the same Valkolakki task only the newest is (latestGradePerTask).
 */
export function computeSkillStatistics(
  grades: RevisionGradingResult[],
  subjectFilter: Subject | 'all' = 'all'
): SkillStat[] {
  const subjects: readonly Subject[] = subjectFilter === 'all' ? SUBJECTS : [subjectFilter];
  const bySkill = new Map<string, SkillObservation[]>();

  for (const grade of latestGradePerTask(grades)) {
    const subject = grade.subject || 'math';
    if (!subjects.includes(subject)) continue;
    const date = answeredAt(grade);

    for (const task of grade.tasks || []) {
      if (task.status === 'not_attempted' && task.score === 0) continue;

      const maxScore = task.maxScore > 0 ? task.maxScore : grade.maxScore > 0 ? grade.maxScore : 6;
      const percentage = Math.min(100, Math.max(0, (task.score / maxScore) * 100));
      const lostPoints = task.score < maxScore;
      const evidence: SkillEvidenceItem = {
        id: `${grade.id}_task_${task.taskId}`,
        sourceTitle: grade.examTitle
          ? `${grade.examTitle} · Task ${task.taskId}`
          : grade.taskLabel || `Task ${task.taskId}`,
        score: task.score,
        maxScore,
        percentage: Math.round(percentage),
        date,
        revisionId: grade.id,
        taskId: task.taskId,
        ...(grade.examTitle ? { examTitle: grade.examTitle } : {}),
        notes: lostPoints
          ? task.pointsLostExplanation || task.whatIsCorrect
          : task.whatIsCorrect || task.pointsLostExplanation,
      };
      const dateMs = new Date(date).getTime();

      const seen = new Set<string>();
      for (const tag of task.skills || []) {
        if (!tag?.skill || seen.has(tag.skill)) continue;
        seen.add(tag.skill);
        const key = `${subject}:${tag.skill}`;
        let list = bySkill.get(key);
        if (!list) bySkill.set(key, (list = []));
        list.push({ score: skillScoreForTask(percentage, tag.performance), dateMs, evidence });
      }
    }
  }

  const results: SkillStat[] = subjects.flatMap((subject) =>
    SKILLS_BY_SUBJECT[subject].map((skill) => {
      const list = bySkill.get(`${subject}:${skill}`) || [];
      const validDates = list.map((o) => o.dateMs).filter(Number.isFinite);
      const newestMs = validDates.length > 0 ? Math.max(...validDates) : NaN;
      let weighted = 0;
      let weights = 0;
      for (const o of list) {
        const w = recencyWeight(o.dateMs, newestMs);
        weighted += w * o.score;
        weights += w;
      }
      const observations = list.length;
      const averagePerformance = weights > 0 ? Math.round(weighted / weights) : 0;
      const evidences = list.map((o) => o.evidence);
      evidences.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      return {
        skill,
        subject,
        averagePerformance,
        observations,
        confidence: calculateConfidence(observations),
        statusType: classifySkill(averagePerformance, observations),
        recentEvidences: evidences,
      };
    })
  );

  // Weakest observed skills first; skills without any evidence last.
  results.sort((a, b) => {
    if (a.observations === 0 && b.observations > 0) return 1;
    if (b.observations === 0 && a.observations > 0) return -1;
    if (a.averagePerformance !== b.averagePerformance) return a.averagePerformance - b.averagePerformance;
    return b.observations - a.observations;
  });
  return results;
}

/** S11: a skill whose newest task is older than this many days hasn't been practised lately. */
export const STALE_AFTER_DAYS = 45;

export interface SkillFreshness {
  /** Whole days since the newest task with this skill was answered. */
  days: number;
  stale: boolean;
}

/** S11: how long ago a skill was last practised; null when it never was. */
export function skillFreshness(stat: Pick<SkillStat, 'recentEvidences'>, now: Date): SkillFreshness | null {
  const newest = Math.max(...stat.recentEvidences.map((e) => Date.parse(e.date)).filter(Number.isFinite));
  if (!Number.isFinite(newest)) return null;
  const days = Math.max(0, Math.floor((now.getTime() - newest) / (24 * 60 * 60 * 1000)));
  return { days, stale: days > STALE_AFTER_DAYS };
}
