import type { TaskSkill, RevisionGradingResult, RevisionCriterionItem, GraderInfo } from '@contract/types';
import { canonicalizeSkill, inferTaskSkill, performanceFromScore } from '@domain/skills';
import type { GradeTypedAnswerParams } from './types';
import { normalizeErrorClass } from './errorClass';

const SKILL_PERFORMANCES: readonly TaskSkill['performance'][] = ['strong', 'adequate', 'weak'];
const CRITERION_STATUSES: readonly RevisionCriterionItem['status'][] = ['passed', 'missed', 'partial'];

/** A number from the model: numbers, numeric strings ("4", " 2.5 ", "1,5") and nothing else. */
export function toNumber(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value.trim().replace(',', '.'));
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** Rounds away float noise such as 0.1 + 0.2, so a sum compares cleanly with the score. */
const tidy = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Coerces one checklist item: numbers parsed, pointsEarned clamped to 0..pointsAllocated, and the
 * status recomputed from the points (the model's status is kept only for a 0-point criterion).
 */
function toCriterion(item: any): RevisionCriterionItem {
  const pointsAllocated = Math.max(0, toNumber(item?.pointsAllocated) ?? 0);
  const pointsEarned = clamp(toNumber(item?.pointsEarned) ?? 0, 0, pointsAllocated);
  let status: RevisionCriterionItem['status'];
  if (pointsAllocated > 0) {
    status = pointsEarned >= pointsAllocated ? 'passed' : pointsEarned === 0 ? 'missed' : 'partial';
  } else {
    status = CRITERION_STATUSES.includes(item?.status) ? item.status : 'passed';
  }
  return {
    criterion: String(item?.criterion ?? ''),
    pointsAllocated,
    pointsEarned,
    status,
    feedback: String(item?.feedback ?? ''),
  };
}

function scoreMismatchNote(language: GradeTypedAnswerParams['language'], criteriaSum: number, modelScore: number) {
  return language === 'en'
    ? `Score corrected: the criteria add up to ${criteriaSum} points, but the model gave ${modelScore}.`
    : `Pisteet korjattu: kriteerien pisteet ovat yhteensä ${criteriaSum}, mutta malli antoi ${modelScore}.`;
}

/**
 * Turns the model's JSON for one graded answer into a RevisionGradingResult: the task id is the
 * exam's task number, numbers are coerced, each criterion is clamped to its allocated points and
 * the score to the known maximum. When the criteria don't add up to the score, the sum wins, the
 * confidence drops to at most Medium and a note says why. Skills are canonicalized (or inferred
 * from the feedback when the model tagged none) and missing text gets a default. The error type is one of
 * `ERROR_CLASSES` (T4). The graded answer, task text and HVP are kept as `submission` (T1; images only counted),
 * with the max points the page sent as `pageMaxScore` (0.2.1), and `grader` says which model graded (T3) when the
 * caller knows.
 */
export function toGradingResult(
  parsed: any,
  params: GradeTypedAnswerParams,
  responseText: string,
  grader?: GraderInfo
): RevisionGradingResult {
  const t = (Array.isArray(parsed?.tasks) ? parsed.tasks[0] : parsed) || {};
  const maxScore = params.maxScore || (toNumber(t.maxScore) ?? 0) || 12;
  const modelScore = clamp(toNumber(t.score) ?? 0, 0, maxScore);

  const criteriaChecklist = Array.isArray(t.criteriaChecklist) ? t.criteriaChecklist.map(toCriterion) : undefined;
  let score = modelScore;
  let confidence: RevisionGradingResult['confidence'] =
    parsed?.confidence === 'Low' ? 'Low' : parsed?.confidence === 'Medium' ? 'Medium' : 'High';
  let confidenceNotes: string | undefined =
    typeof parsed?.confidenceNotes === 'string' ? parsed.confidenceNotes : undefined;

  if (criteriaChecklist && criteriaChecklist.length > 0) {
    const criteriaSum = tidy(criteriaChecklist.reduce((sum, c) => sum + c.pointsEarned, 0));
    if (criteriaSum !== tidy(modelScore)) {
      score = clamp(criteriaSum, 0, maxScore);
      if (confidence === 'High') confidence = 'Medium';
      const note = scoreMismatchNote(params.language, criteriaSum, tidy(modelScore));
      confidenceNotes = confidenceNotes?.trim() ? `${confidenceNotes.trim()} ${note}` : note;
    }
  }
  const performance = performanceFromScore(score, maxScore);

  const skills: TaskSkill[] = [];
  for (const sk of Array.isArray(t.skills) ? t.skills : []) {
    const skill = canonicalizeSkill(typeof sk === 'string' ? sk : sk?.skill, params.subject);
    if (skill && !skills.some((s) => s.skill === skill)) {
      skills.push({ skill, performance: SKILL_PERFORMANCES.includes(sk?.performance) ? sk.performance : performance });
    }
  }
  if (skills.length === 0) skills.push({ skill: inferTaskSkill(t, params.subject), performance });

  const fullPoints = score === maxScore;
  // T4: `None` means no points were lost, so the type follows the saved score, which the criteria sum may have
  // changed: None at full points, and never None when points were lost (`other` when the model gave no real type).
  const modelErrorClass = t.errorClassification ? normalizeErrorClass(t.errorClassification) : 'None';
  const errorClassification = fullPoints ? 'None' : modelErrorClass === 'None' ? 'other' : modelErrorClass;
  return {
    id: 'rev_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
    createdAt: new Date().toISOString(),
    subject: params.subject,
    source: params.source,
    examKey: params.examKey,
    examTitle: params.examTitle,
    hvpVersion: params.hvpVersion,
    taskLabel: params.examTitle ? `${params.examTitle} · ${params.questionId}` : parsed?.taskLabel || params.questionId,
    totalScore: score,
    maxScore,
    tasks: [
      {
        taskId: params.questionId,
        taskTitle: t.taskTitle || undefined,
        score,
        maxScore,
        status: score > 0 ? 'completed' : 'incomplete',
        skills,
        criteriaChecklist,
        whatIsCorrect: String(t.whatIsCorrect || 'Steps and calculations verified against HVP.'),
        pointsLostExplanation: String(
          t.pointsLostExplanation ||
            (fullPoints ? 'None. All criteria fulfilled.' : 'Deductions per YTL marking guide.')
        ),
        errorClassification,
        correctApproach: String(t.correctApproach || ''),
        alternativePaths: t.alternativePaths ? String(t.alternativePaths) : undefined,
      },
    ],
    rawReport: responseText,
    confidence,
    confidenceNotes,
    submission: {
      answerText: params.answerText,
      questionText: params.questionText,
      hvpText: params.hvpText,
      hvpVersion: params.hvpVersion,
      imageCount: params.answerImages?.length ?? 0,
      // 0.2.1: what the page said, to tell a page-reading bug from a model one in debug reports.
      ...(params.maxScore ? { pageMaxScore: params.maxScore } : {}),
    },
    ...(grader ? { grader } : {}),
  };
}
