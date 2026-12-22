import type { TaskSkill, RevisionGradingResult, RevisionCriterionItem, GraderInfo } from '@contract/types';
import { toErrorClass } from '@domain/errorClasses';
import { canonicalizeSkill, inferTaskSkill, performanceFromScore } from '@domain/skills';
import type { GradeTypedAnswerParams } from './types';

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

/** L9: the text of a field the model left out, in the feedback language (Finnish unless English was asked for). */
const MISSING_TEXT = {
  fi: {
    whatIsCorrect: 'Malli ei kertonut, mikä vastauksessa meni oikein.',
    noPointsLost: 'Ei pistevähennyksiä.',
    pointsLost: 'Malli ei perustellut pistevähennyksiä.',
  },
  en: {
    whatIsCorrect: "The model didn't say what is correct in the answer.",
    noPointsLost: 'No points lost.',
    pointsLost: "The model didn't explain the lost points.",
  },
};

/** One entry of the model's `tasks`: a subtask such as 5.1 when the model graded the parts separately. */
interface ModelPart {
  /** "5.1": the model's taskId, else its title, else the exam task number and the entry's position. */
  label: string;
  raw: any;
  /** The model's score for this part, clamped to 0..the task's max points. */
  modelScore: number;
  /** The part's max points, when the model gave a positive number. */
  maxScore?: number;
  criteria?: RevisionCriterionItem[];
  /** The part's points after the criteria check: the criteria sum when they don't add up to the model's score. */
  score: number;
}

/** The points a part's criteria are worth together, or undefined when it has no criteria. */
const allocatedPoints = (p: ModelPart) =>
  p.criteria?.length ? tidy(p.criteria.reduce((sum, c) => sum + c.pointsAllocated, 0)) : undefined;

/**
 * L10: a note when the criteria are worth more or fewer points than the task's maximum (a checklist that doesn't fit
 * the task), else undefined. The whole task is checked first, a subtask without criteria counting as its own maximum;
 * then each subtask that has a maximum, since two wrong ones can still add up to the right total.
 */
function allocationMismatchNote(
  parts: ModelPart[],
  maxScore: number,
  language: GradeTypedAnswerParams['language']
): string | undefined {
  const allocated = parts.map(allocatedPoints);
  if (allocated.every((n) => n === undefined)) return undefined;
  const note = (sum: number, max: number, label?: string) =>
    language === 'en'
      ? `The criteria${label ? ` of ${label}` : ''} are worth ${sum} points in total, but the maximum is ${max}.`
      : `${label ? `Kohdan ${label} kriteerit` : 'Kriteerit'} ovat yhteensä ${sum} pisteen arvoiset, mutta maksimi on ${max}.`;

  const worth = parts.map((p, i) => allocated[i] ?? p.maxScore);
  if (worth.every((n) => n !== undefined)) {
    const sum = tidy(worth.reduce((total: number, n) => total + n!, 0));
    if (sum !== tidy(maxScore)) return note(sum, maxScore);
  }
  if (parts.length === 1) return undefined;
  const notes = parts.flatMap((p, i) => {
    const sum = allocated[i];
    return sum !== undefined && p.maxScore !== undefined && sum !== tidy(p.maxScore)
      ? [note(sum, p.maxScore, p.label)]
      : [];
  });
  return notes.length > 0 ? notes.join(' ') : undefined;
}

/**
 * The task entries of the model's reply: every object in `tasks` (a task with subtasks such as 5.1 and 5.2 may come
 * back as one entry per subtask), or the reply itself when it has no `tasks` array.
 */
function modelTaskEntries(parsed: any): any[] {
  if (!Array.isArray(parsed?.tasks)) return [parsed && typeof parsed === 'object' ? parsed : {}];
  const entries = parsed.tasks.filter((t: unknown) => t && typeof t === 'object');
  return entries.length > 0 ? entries : [{}];
}

/** Text from the model: a non-empty string (trimmed) or a number, else undefined. */
function nonEmpty(value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

/** One text field of every part: the part's own text when there is one part, else each labelled ("**5.1:** …"). */
function mergedText(parts: ModelPart[], field: string): string | undefined {
  if (parts.length === 1) return nonEmpty(parts[0].raw[field]);
  const texts = parts.flatMap((p) => {
    const text = nonEmpty(p.raw[field]);
    return text ? [`**${p.label}:** ${text}`] : [];
  });
  return texts.length > 0 ? texts.join('\n\n') : undefined;
}

const PERFORMANCE_RANK: Record<TaskSkill['performance'], number> = { weak: 0, adequate: 1, strong: 2 };

/**
 * Turns the model's JSON for one graded answer into a RevisionGradingResult: the task id is the
 * exam's task number, numbers are coerced, each criterion is clamped to its allocated points and
 * the score to the known maximum. When the criteria don't add up to the score, the sum wins, the
 * confidence drops to at most Medium and a note says why; the same goes for criteria whose allocated
 * points don't add up to the maximum (L10; the points stay as they are). Skills are canonicalized (or inferred
 * from the feedback when the model tagged none) and missing text gets a default in the feedback language (L9).
 * The error type is one of `ERROR_CLASSES` (T4). The graded answer, task text and HVP are kept as `submission` (T1; images only counted),
 * with the max points the page sent as `pageMaxScore` (0.2.1), and `grader` says which model graded (T3) when the
 * caller knows.
 *
 * A grade holds one task (the exam's task number), but the model may grade a task's subtasks as separate entries
 * of `tasks` (5.1 for 4 p. and 5.2 for 8 p.). All entries count: their scores are added up, their criteria are
 * listed together with the subtask in front ("5.1: …"), and their texts are joined, each under its subtask.
 */
export function toGradingResult(
  parsed: any,
  params: GradeTypedAnswerParams,
  responseText: string,
  grader?: GraderInfo
): RevisionGradingResult {
  const entries = modelTaskEntries(parsed);
  const partMaxes = entries.map((t) => {
    const n = toNumber(t.maxScore);
    return n !== undefined && n > 0 ? n : undefined;
  });
  const partMaxSum = partMaxes.every((n) => n !== undefined)
    ? tidy(partMaxes.reduce((sum: number, n) => sum + n!, 0))
    : undefined;
  const maxScore = params.maxScore || partMaxSum || (toNumber(parsed?.maxScore) ?? 0) || 12;

  const multi = entries.length > 1;
  const parts: ModelPart[] = entries.map((raw, i) => {
    const label = nonEmpty(raw.taskId) ?? nonEmpty(raw.taskTitle) ?? `${params.questionId}.${i + 1}`;
    const modelScore = clamp(toNumber(raw.score) ?? 0, 0, maxScore);
    const criteria = Array.isArray(raw.criteriaChecklist)
      ? raw.criteriaChecklist.map((item: any) => {
          const c = toCriterion(item);
          // Several subtasks: say which one each criterion belongs to, unless the model already did.
          return multi && !c.criterion.startsWith(label) ? { ...c, criterion: `${label}: ${c.criterion}` } : c;
        })
      : undefined;
    const score =
      criteria && criteria.length > 0 ? tidy(criteria.reduce((sum, c) => sum + c.pointsEarned, 0)) : modelScore;
    return { label, raw, modelScore, maxScore: partMaxes[i], criteria, score };
  });

  const hasChecklist = parts.some((p) => p.criteria !== undefined);
  const criteriaChecklist = hasChecklist ? parts.flatMap((p) => p.criteria ?? []) : undefined;
  const modelScore = clamp(tidy(parts.reduce((sum, p) => sum + p.modelScore, 0)), 0, maxScore);
  let score = modelScore;
  let confidence: RevisionGradingResult['confidence'] =
    parsed?.confidence === 'Low' ? 'Low' : parsed?.confidence === 'Medium' ? 'Medium' : 'High';
  let confidenceNotes: string | undefined =
    typeof parsed?.confidenceNotes === 'string' ? parsed.confidenceNotes : undefined;

  /** Something in the reply doesn't add up: confidence at most Medium, and the note says what. */
  const lowerConfidence = (note: string) => {
    if (confidence === 'High') confidence = 'Medium';
    confidenceNotes = confidenceNotes?.trim() ? `${confidenceNotes.trim()} ${note}` : note;
  };
  if (parts.some((p) => p.score !== tidy(p.modelScore))) {
    const criteriaSum = tidy(parts.reduce((sum, p) => sum + p.score, 0));
    score = clamp(criteriaSum, 0, maxScore);
    const modelSum = tidy(parts.reduce((sum, p) => sum + p.modelScore, 0));
    lowerConfidence(scoreMismatchNote(params.language, criteriaSum, modelSum));
  }
  const allocationNote = allocationMismatchNote(parts, maxScore, params.language);
  if (allocationNote) lowerConfidence(allocationNote);

  const performance = performanceFromScore(score, maxScore);
  const whatIsCorrect = mergedText(parts, 'whatIsCorrect');
  const pointsLostExplanation = mergedText(parts, 'pointsLostExplanation');
  const correctApproach = mergedText(parts, 'correctApproach');
  const alternativePaths = mergedText(parts, 'alternativePaths');
  const titles = [...new Set(parts.map((p) => nonEmpty(p.raw.taskTitle)).filter((x): x is string => !!x))];
  const taskTitle = titles.length > 0 ? titles.join(' · ') : undefined;

  // A skill tagged in several subtasks keeps its weakest performance.
  const skills: TaskSkill[] = [];
  for (const sk of parts.flatMap((p) => (Array.isArray(p.raw.skills) ? p.raw.skills : []))) {
    const skill = canonicalizeSkill(typeof sk === 'string' ? sk : sk?.skill, params.subject);
    if (!skill) continue;
    const skillPerformance: TaskSkill['performance'] = SKILL_PERFORMANCES.includes(sk?.performance)
      ? sk.performance
      : performance;
    const known = skills.find((s) => s.skill === skill);
    if (!known) skills.push({ skill, performance: skillPerformance });
    else if (PERFORMANCE_RANK[skillPerformance] < PERFORMANCE_RANK[known.performance])
      known.performance = skillPerformance;
  }
  if (skills.length === 0) {
    skills.push({
      skill: inferTaskSkill({ taskTitle, whatIsCorrect, correctApproach, pointsLostExplanation }, params.subject),
      performance,
    });
  }

  const fullPoints = score === maxScore;
  const missingText = MISSING_TEXT[params.language === 'en' ? 'en' : 'fi'];
  // T4: `None` means no points were lost, so the type follows the saved score, which the criteria sum may have
  // changed: None at full points, and never None when points were lost (`other` when the model gave no real type).
  // With subtasks, the type of the first one that lost points, else of the first that has one.
  const lostPoints = (p: ModelPart) => p.maxScore === undefined || p.score < p.maxScore;
  const partClasses = [...parts.filter(lostPoints), ...parts]
    .map((p) => (p.raw.errorClassification ? toErrorClass(p.raw.errorClassification) : 'None'))
    .filter((c) => c !== 'None');
  const errorClassification = fullPoints ? 'None' : (partClasses[0] ?? 'other');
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
        taskTitle,
        score,
        maxScore,
        status: score > 0 ? 'completed' : 'incomplete',
        skills,
        criteriaChecklist,
        whatIsCorrect: whatIsCorrect ?? missingText.whatIsCorrect,
        pointsLostExplanation:
          pointsLostExplanation ?? (fullPoints ? missingText.noPointsLost : missingText.pointsLost),
        errorClassification,
        correctApproach: correctApproach ?? '',
        alternativePaths,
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
