import {
  ConfidenceLevel,
  ExamTask,
  Subject,
  TaskAdjustment,
  TaskCriterion,
  TaskError,
  TaskSkill,
} from '../../src/types';
import { ExamSession, getExamStructure, getRootProblemNumber, maxPointsForTask } from '../../src/utils/examStructure';
import { canonicalizeSkill, inferSkillFromText } from '../../src/utils/skillMapping';

/**
 * Turns the model's grading JSON into validated tasks.
 *
 * The model proposes points per criterion; everything that can be computed is computed here:
 * the task score is the sum of the criteria plus adjustments, clamped to the task maximum, and
 * every inconsistency is recorded as a review reason instead of being silently accepted.
 */

export class InvalidGradingOutput extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidGradingOutput';
  }
}

const toInt = (value: unknown): number | undefined => {
  const n = typeof value === 'string' ? Number(value.replace(',', '.')) : Number(value);
  return typeof value !== 'boolean' && value !== null && value !== '' && Number.isFinite(n) ? Math.round(n) : undefined;
};

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

function readConfidence(value: unknown): ConfidenceLevel {
  const v = text(value).toLowerCase();
  return v === 'low' ? 'Low' : v === 'medium' ? 'Medium' : 'High';
}

/** "Tehtävä 3", "Task 3.", 3 -> "3"; "2.1" and "4b" are kept as subtask ids. */
export function normalizeTaskId(value: unknown): string {
  const raw = String(value ?? '').trim();
  const match = /(\d+(?:\.\d+)?[a-z]?)/i.exec(raw);
  return match ? match[1].toLowerCase() : '';
}

function readCriteria(raw: unknown): TaskCriterion[] {
  if (!Array.isArray(raw)) return [];
  const out: TaskCriterion[] = [];
  for (const c of raw) {
    const maxPoints = toInt(c?.maxPoints ?? c?.pointsAllocated);
    const awarded = toInt(c?.awardedPoints ?? c?.pointsEarned);
    const description = text(c?.description ?? c?.criterion);
    if (maxPoints === undefined || awarded === undefined || maxPoints < 0 || !description) continue;
    out.push({
      description,
      maxPoints,
      awardedPoints: Math.min(maxPoints, Math.max(0, awarded)),
      comment: text(c?.comment ?? c?.feedback) || undefined,
    });
  }
  return out;
}

function readAdjustments(raw: unknown): TaskAdjustment[] {
  if (!Array.isArray(raw)) return [];
  const out: TaskAdjustment[] = [];
  for (const a of raw) {
    const points = toInt(a?.points);
    const reason = text(a?.reason);
    if (points === undefined || points === 0 || !reason) continue;
    out.push({ reason, points });
  }
  return out;
}

function readErrors(raw: unknown): TaskError[] {
  if (!Array.isArray(raw)) return [];
  const out: TaskError[] = [];
  for (const e of raw) {
    const description = text(e?.description);
    if (!description) continue;
    out.push({
      category: (text(e?.category) || 'other').toLowerCase().replace(/[^a-z0-9äöå]+/gi, '_').replace(/^_|_$/g, ''),
      pointsLost: Math.max(0, toInt(e?.pointsLost) ?? 0),
      description,
    });
  }
  return out;
}

/** Deductions derived from the criteria and adjustments, used when the model's own list does not add up. */
function errorsFromCriteria(criteria: TaskCriterion[], adjustments: TaskAdjustment[]): TaskError[] {
  const errors: TaskError[] = [];
  for (const c of criteria) {
    if (c.awardedPoints < c.maxPoints) {
      errors.push({
        category: 'criterion_not_met',
        pointsLost: c.maxPoints - c.awardedPoints,
        description: c.comment ? `${c.description}: ${c.comment}` : c.description,
      });
    }
  }
  for (const a of adjustments) {
    if (a.points < 0) errors.push({ category: 'general_deduction', pointsLost: -a.points, description: a.reason });
  }
  return errors;
}

function performanceFor(score: number, maxScore: number): TaskSkill['performance'] {
  return score === maxScore ? 'strong' : score >= maxScore * 0.5 ? 'adequate' : 'weak';
}

export interface NormalizedGrading {
  tasks: ExamTask[];
}

export function normalizeGradedTask(raw: any, subject: Subject, session?: ExamSession): ExamTask {
  const taskId = normalizeTaskId(raw?.taskId);
  if (!taskId) throw new InvalidGradingOutput('A graded task has no task number.');

  const structure = getExamStructure(subject, session);
  const structureMax = maxPointsForTask(structure, taskId);
  const isSubtask = taskId !== String(getRootProblemNumber(taskId));
  const reasons: string[] = [];

  const criteria = readCriteria(raw?.criteria);
  const adjustments = readAdjustments(raw?.adjustments);
  const criteriaMax = criteria.reduce((s, c) => s + c.maxPoints, 0);

  let maxScore = toInt(raw?.maxScore);
  if (maxScore === undefined || maxScore <= 0) {
    maxScore = criteriaMax > 0 ? criteriaMax : structureMax;
  }
  if (maxScore === undefined || maxScore <= 0) {
    throw new InvalidGradingOutput(`Task ${taskId} has no maximum score.`);
  }
  if (structureMax !== undefined) {
    if (maxScore > structureMax) {
      reasons.push(`The model gave task ${taskId} a maximum of ${maxScore} p; the examination structure allows ${structureMax} p.`);
      maxScore = structureMax;
    } else if (!isSubtask && maxScore < structureMax) {
      // Not corrected: older or practice papers can have other task values, and the HVP is the authority.
      reasons.push(`The model gave task ${taskId} a maximum of ${maxScore} p; the examination structure expects ${structureMax} p.`);
    }
  }

  const attempted = raw?.attempted !== false;
  const stated = toInt(raw?.score);
  let score: number;

  if (!attempted) {
    score = 0;
  } else if (criteria.length > 0) {
    const computed = Math.min(
      maxScore,
      Math.max(0, criteria.reduce((s, c) => s + c.awardedPoints, 0) + adjustments.reduce((s, a) => s + a.points, 0))
    );
    if (criteriaMax !== maxScore) {
      reasons.push(`The scoring items add up to ${criteriaMax} p but the task maximum is ${maxScore} p.`);
    }
    if (stated !== undefined && stated !== computed) {
      reasons.push(`The model stated ${stated} p but its scoring items add up to ${computed} p; the computed value is used.`);
    }
    score = computed;
  } else if (stated !== undefined) {
    reasons.push('The model gave no scoring items for this task, so the score could not be checked.');
    score = Math.min(maxScore, Math.max(0, stated));
  } else {
    throw new InvalidGradingOutput(`Task ${taskId} has neither a score nor scoring items.`);
  }

  const confidence = readConfidence(raw?.confidence);
  const confidenceNote = text(raw?.confidenceNote ?? raw?.confidenceNotes) || undefined;
  if (confidence === 'Low') reasons.push(confidenceNote || 'The model reported low confidence in this grade.');

  // The model's error list is kept only if it accounts for exactly the lost points.
  let errors = readErrors(raw?.errors);
  const lost = maxScore - score;
  if (!attempted || lost === 0) {
    errors = [];
  } else if (errors.reduce((s, e) => s + e.pointsLost, 0) !== lost) {
    const derived = errorsFromCriteria(criteria, adjustments);
    if (derived.length > 0) errors = derived;
  }

  const summary = text(raw?.summary);
  const title = text(raw?.title ?? raw?.taskTitle) || undefined;
  const correctApproach = text(raw?.correctApproach) || undefined;
  const skill =
    canonicalizeSkill(text(raw?.skill), subject) ||
    inferSkillFromText(`${title || ''} ${correctApproach || ''} ${summary}`, subject) ||
    (subject === 'math' ? 'algebra' : 'mechanics');

  return {
    taskId,
    title,
    score,
    maxScore,
    status: attempted ? 'completed' : 'not_attempted',
    result: !attempted ? null : score === maxScore ? 'correct' : score > 0 ? 'partially_correct' : 'incorrect',
    errors,
    skills: [{ skill, performance: performanceFor(score, maxScore) }],
    gradingExplanation:
      summary || (attempted ? (score === maxScore ? 'All criteria met.' : 'See the scoring items.') : 'Task not attempted.'),
    criteria: criteria.length > 0 ? criteria : undefined,
    adjustments: adjustments.length > 0 ? adjustments : undefined,
    correctApproach,
    confidence,
    confidenceNote,
    needsReview: reasons.length > 0 || undefined,
    reviewReasons: reasons.length > 0 ? reasons : undefined,
  };
}

/** Validates a whole grading reply. Throws when it cannot be used at all. */
export function normalizeGrading(parsed: any, subject: Subject, session?: ExamSession): NormalizedGrading {
  const rawTasks = Array.isArray(parsed) ? parsed : parsed?.tasks;
  if (!Array.isArray(rawTasks)) {
    throw new InvalidGradingOutput('The grading reply has no "tasks" list.');
  }
  const byId = new Map<string, ExamTask>();
  for (const raw of rawTasks) {
    const task = normalizeGradedTask(raw, subject, session);
    if (byId.has(task.taskId)) {
      throw new InvalidGradingOutput(`Task ${task.taskId} appears twice in the grading reply.`);
    }
    byId.set(task.taskId, task);
  }
  const tasks = [...byId.values()].sort(
    (a, b) => parseFloat(a.taskId) - parseFloat(b.taskId) || a.taskId.localeCompare(b.taskId)
  );
  return { tasks };
}

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)];
};

/**
 * Combines independent grading runs of the same submission.
 *
 * For each task the run whose score is the median is kept as the result (its criteria stay
 * consistent with its score). A task is marked for review when the runs differ by more than
 * `tolerance` points or when a run did not grade it at all.
 */
export function mergeGradingRuns(runs: ExamTask[][], tolerance = 1): ExamTask[] {
  if (runs.length === 0) return [];
  if (runs.length === 1) return runs[0];

  const ids = new Set(runs.flatMap((r) => r.map((t) => t.taskId)));
  const merged: ExamTask[] = [];
  for (const id of ids) {
    const versions = runs.map((r) => r.find((t) => t.taskId === id)).filter((t): t is ExamTask => !!t);
    const scores = versions.map((t) => t.score);
    const chosenScore = median(scores);
    const chosen = versions.find((t) => t.score === chosenScore)!;
    const reasons = [...(chosen.reviewReasons || [])];
    const spread = Math.max(...scores) - Math.min(...scores);
    if (spread > tolerance) {
      reasons.push(`Independent grading runs disagreed: ${scores.join(', ')} p. The middle value is shown.`);
    }
    if (versions.length < runs.length) {
      reasons.push(`Only ${versions.length} of ${runs.length} grading runs found an answer to this task.`);
    }
    merged.push({
      ...chosen,
      runScores: scores,
      needsReview: reasons.length > 0 || undefined,
      reviewReasons: reasons.length > 0 ? reasons : undefined,
    });
  }
  return merged.sort((a, b) => parseFloat(a.taskId) - parseFloat(b.taskId) || a.taskId.localeCompare(b.taskId));
}

/** A readable report of the structured result, shown by "View Full Report". */
export function renderGradingReport(tasks: ExamTask[]): string {
  const lines: string[] = [];
  for (const t of tasks) {
    lines.push(`## Task ${t.taskId}${t.title ? `: ${t.title}` : ''}`, '', `Score: ${t.score} / ${t.maxScore}`);
    if (t.confidence) lines.push(`Confidence: ${t.confidence}${t.confidenceNote ? ` (${t.confidenceNote})` : ''}`);
    if (t.runScores && t.runScores.length > 1) lines.push(`Grading runs: ${t.runScores.join(', ')}`);
    lines.push('', t.gradingExplanation, '');
    if (t.criteria?.length) {
      lines.push('### Scoring items');
      for (const c of t.criteria) {
        lines.push(`- ${c.awardedPoints} / ${c.maxPoints} p: ${c.description}${c.comment ? ` (${c.comment})` : ''}`);
      }
      lines.push('');
    }
    if (t.adjustments?.length) {
      lines.push('### Adjustments');
      for (const a of t.adjustments) lines.push(`- ${a.points > 0 ? '+' : ''}${a.points} p: ${a.reason}`);
      lines.push('');
    }
    if (t.correctApproach) lines.push('### Correct approach', t.correctApproach, '');
    if (t.reviewReasons?.length) {
      lines.push('### Check by hand');
      for (const r of t.reviewReasons) lines.push(`- ${r}`);
      lines.push('');
    }
  }
  return lines.join('\n').trim();
}
