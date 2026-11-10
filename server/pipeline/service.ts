import {
  GenerateHintLadderParams,
  GradeExamRequestParams,
  GradeRevisionRequestParams,
  UploadedFilePart,
  robustJsonParse,
} from '../geminiService';
import { getHintLadderSystemPrompt, getMistakeReviewSystemPrompt } from '../gradingPrompts';
import { PageTile, groupTilesByPage } from '../ingest/pageImages';
import {
  DocumentKind,
  Transcript,
  loadCachedTranscript,
  sha256Hex,
  transcribeDocument,
  transcriptToText,
} from '../ingest/transcribe';
import { LlmPart, LlmProvider, LlmRequest, LlmUsage, addUsage, emptyUsage } from '../llm/types';
import {
  ExamTask,
  GradedExam,
  GradedRevisionTask,
  HintLadderResult,
  MistakeReviewItem,
  MistakeReviewResult,
  ParsedExamMetadata,
  ParsedExamTask,
  PostExamActionPlan,
  RevisionCriterionItem,
  RevisionGradingResult,
  Subject,
  TaskSkill,
} from '../../src/types';
import { canonicalizeSkill, inferSkillFromText } from '../../src/utils/skillMapping';
import { computeExamTotals } from '../../src/utils/ytlSections';
import {
  InvalidGradingOutput,
  mergeGradingRuns,
  normalizeGrading,
  normalizeTaskId,
  readAdjustments,
  renderGradingReport,
} from './gradingSchema';
import { feedbackLanguage, msg } from './messages';
import {
  CATALOGUE_SYSTEM_PROMPT,
  buildCataloguePrompt,
  buildGradingSystemPrompt,
  buildRevisionSystemPrompt,
} from './prompts';
import { ReferenceQuery, findReference, rememberReference } from './referenceStore';

/**
 * The provider-neutral pipeline: scanned documents are read into text once, then every feature
 * works from that text (plus the candidate's page images) and returns validated JSON.
 */

export interface PipelineHooks {
  /** Receives short progress messages for the job status shown to the user. */
  onStage?: (stage: string) => void;
}

const newId = (prefix: string) => `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

function gradingRuns(): number {
  const n = Number(process.env.GRADING_RUNS);
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : 2;
}

function gradingReasoning(): LlmRequest['reasoning'] {
  const v = (process.env.GRADING_REASONING || '').toLowerCase();
  return v === 'low' || v === 'max' || v === 'none' ? v : 'high';
}

/** The candidate's page images as prompt parts, each page announced so the model can cite it. */
function pageImageParts(tiles: PageTile[] | undefined): LlmPart[] {
  if (!tiles || tiles.length === 0) return [];
  const maxImages = Number(process.env.GRADING_MAX_IMAGES) || 120;
  if (tiles.length > maxImages) return [];
  const parts: LlmPart[] = [];
  for (const page of groupTilesByPage(tiles)) {
    parts.push({ type: 'text', text: `[Image of page ${page[0].page}${page.length > 1 ? ', in two overlapping halves' : ''}]` });
    for (const t of page) parts.push({ type: 'image', image: { mimeType: t.mimeType, data: t.data } });
  }
  return parts;
}

interface ReadDocument {
  transcript: Transcript;
  tiles?: PageTile[];
}

async function readDocument(
  llm: LlmProvider,
  file: UploadedFilePart,
  kind: DocumentKind,
  label: string,
  usage: LlmUsage,
  hooks: PipelineHooks,
  wantTiles = false
): Promise<ReadDocument> {
  hooks.onStage?.(`Reading ${label}...`);
  const result = await transcribeDocument(llm, file.buffer, kind, {
    wantTiles,
    onProgress: (done, total) => hooks.onStage?.(`Reading ${label}: page ${done} of ${total}`),
  });
  addUsage(usage, result.usage);
  if (result.transcript.pages.every((p) => !p || p === '[blank page]')) {
    throw new Error(`No readable content was found in ${label}. Check that the right file was uploaded.`);
  }
  return { transcript: result.transcript, tiles: result.tiles };
}

/** One JSON call with a single repeat when the reply is cut off or cannot be used. */
async function generateJson<T>(
  llm: LlmProvider,
  request: LlmRequest,
  usage: LlmUsage,
  validate: (parsed: any) => T
): Promise<T> {
  let lastError: Error | undefined;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const result = await llm.generate({ ...request, json: true, label: attempt === 1 ? request.label : `${request.label} (repeat)` });
    addUsage(usage, result.usage);
    try {
      if (result.finishReason === 'length') {
        throw new InvalidGradingOutput('The model ran out of output space before finishing its answer.');
      }
      return validate(robustJsonParse<any>(result.text));
    } catch (err) {
      lastError = err as Error;
      console.warn(`[pipeline] ${request.label}: unusable reply (${lastError.message})`);
    }
  }
  throw new Error(`The model did not return a usable answer: ${lastError?.message}`);
}

const SEASON_LABEL = { spring: 'spring', autumn: 'autumn' } as const;

// ---------------------------------------------------------------------------------------------
// Full exam grading
// ---------------------------------------------------------------------------------------------

export async function gradeExam(
  llm: LlmProvider,
  params: GradeExamRequestParams,
  hooks: PipelineHooks = {}
): Promise<GradedExam> {
  const started = Date.now();
  const usage = emptyUsage();
  const session = { year: params.year, season: params.season };

  const hvp = params.ytlFile
    ? await readDocument(llm, params.ytlFile, 'hvp', 'the assessment criteria (HVP)', usage, hooks)
    : undefined;
  const solution = params.solutionFile
    ? await readDocument(llm, params.solutionFile, 'solution', 'the model solution', usage, hooks)
    : undefined;
  const paper = params.examFile
    ? await readDocument(llm, params.examFile, 'exam', 'the examination paper', usage, hooks)
    : undefined;
  if (!hvp && !solution && !paper) {
    throw new Error('An official reference document (the HVP is recommended) is required for grading.');
  }
  const student = await readDocument(llm, params.studentFile, 'student', 'your answers', usage, hooks, true);

  // Reference text first: it is identical for every grading of this exam, so it is billed at the cache price.
  const parts: LlmPart[] = [];
  if (hvp) parts.push({ type: 'text', text: `# OFFICIAL ASSESSMENT CRITERIA (HVP)\n\n${transcriptToText(hvp.transcript)}` });
  if (solution) parts.push({ type: 'text', text: `# MODEL SOLUTION\n\n${transcriptToText(solution.transcript)}` });
  if (paper) parts.push({ type: 'text', text: `# EXAMINATION PAPER\n\n${transcriptToText(paper.transcript)}` });
  parts.push({ type: 'text', text: `# CANDIDATE'S SUBMISSION: TRANSCRIPTION\n\n${transcriptToText(student.transcript)}` });
  const images = pageImageParts(student.tiles);
  if (images.length > 0) {
    parts.push({ type: 'text', text: "# CANDIDATE'S SUBMISSION: PAGE IMAGES" }, ...images);
  }
  parts.push({
    type: 'text',
    text:
      `Grade the candidate's submission for the ${params.subject === 'math' ? 'Long Mathematics' : 'Physics'} examination of ` +
      `${SEASON_LABEL[params.season]} ${params.year}. Grade every task the candidate answered, from the first page to the last. ` +
      'Reply with the JSON object described in your instructions.',
  });

  const runs = gradingRuns();
  hooks.onStage?.(runs > 1 ? `Grading your answers (${runs} independent runs)...` : 'Grading your answers...');
  const system = buildGradingSystemPrompt(params.subject, session);
  const runResults = await Promise.all(
    Array.from({ length: runs }, (_, i) =>
      generateJson(
        llm,
        { label: `grade exam run ${i + 1}/${runs}`, system, parts, reasoning: gradingReasoning(), maxOutputTokens: 48000 },
        usage,
        (parsed) => normalizeGrading(parsed, params.subject, session).tasks
      )
    )
  );
  const tasks = mergeGradingRuns(runResults);
  if (tasks.length === 0) {
    throw new Error('No answered tasks were found in the submission. Check that the right file was uploaded.');
  }

  const reviewTasks = tasks.filter((t) => t.needsReview);
  const cutOff = [hvp, solution, paper, student].flatMap((d) =>
    d && d.transcript.problemPages.length ? [`${d.transcript.kind} page ${d.transcript.problemPages.join(', ')}`] : []
  );
  const reasons: string[] = [];
  if (reviewTasks.length > 0) reasons.push(msg().checkTasks(reviewTasks.map((t) => t.taskId)));
  if (cutOff.length > 0) reasons.push(msg().pagesCutOff(cutOff));
  if (student.tiles && images.length === 0) reasons.push(msg().tooManyImages());

  const exam: GradedExam = {
    id: newId('exam'),
    exam: { subject: params.subject, year: params.year, season: params.season, ...computeExamTotals(params.subject, tasks, undefined, session) },
    tasks,
    createdAt: new Date().toISOString(),
    lowConfidence: reasons.length > 0,
    lowConfidenceReason: reasons.length > 0 ? reasons.join(' ') : undefined,
    rawReport: renderGradingReport(tasks),
    grading: {
      provider: llm.name,
      model: llm.model,
      runs,
      inputTokens: usage.inputTokens,
      cachedInputTokens: usage.cachedInputTokens,
      outputTokens: usage.outputTokens,
      estimatedCostUsd: usage.estimatedCostUsd,
      durationSeconds: Math.round((Date.now() - started) / 1000),
      hvpSha256: hvp?.transcript.sha256,
      studentSha256: student.transcript.sha256,
      examSha256: paper?.transcript.sha256,
      solutionSha256: solution?.transcript.sha256,
    },
  };

  if (hvp) {
    rememberReference({ examKey: `${params.subject}_${params.year}_${params.season}`, examId: exam.id }, hvp.transcript.sha256);
  }
  return exam;
}

// ---------------------------------------------------------------------------------------------
// Stored assessment criteria
// ---------------------------------------------------------------------------------------------

function storedHvp(llm: LlmProvider, query: ReferenceQuery): Transcript | null {
  const sha = findReference(query);
  return sha ? loadCachedTranscript(sha, 'hvp', llm.model) : null;
}

export function checkHasReference(
  llm: LlmProvider,
  criteria: { sha256?: string; examKey?: string; examId?: string }
): { hasReference: boolean; examKey?: string; sha256?: string; expiresAt?: number } {
  const sha = criteria.sha256 || findReference(criteria);
  const found = !!sha && !!loadCachedTranscript(sha, 'hvp', llm.model);
  return { hasReference: found, examKey: criteria.examKey, sha256: found ? sha : criteria.sha256 };
}

async function resolveHvp(
  llm: LlmProvider,
  hvpFile: UploadedFilePart | undefined,
  query: ReferenceQuery,
  usage: LlmUsage,
  hooks: PipelineHooks
): Promise<Transcript> {
  if (hvpFile) {
    const doc = await readDocument(llm, hvpFile, 'hvp', 'the assessment criteria (HVP)', usage, hooks);
    rememberReference(query, doc.transcript.sha256);
    return doc.transcript;
  }
  const stored = storedHvp(llm, query);
  if (!stored) {
    throw new Error('The official assessment criteria (HVP) are required. Upload the HVP PDF or choose a graded exam.');
  }
  return stored;
}

// ---------------------------------------------------------------------------------------------
// Revision grading (one redone task)
// ---------------------------------------------------------------------------------------------

function normalizeRevisionTask(raw: any, index: number, subject: Subject, fallbackId?: string): GradedRevisionTask {
  const taskId = normalizeTaskId(raw?.taskId) || normalizeTaskId(fallbackId) || `${index + 1}`;
  const checklist: RevisionCriterionItem[] = [];
  for (const c of Array.isArray(raw?.criteriaChecklist) ? raw.criteriaChecklist : []) {
    const allocated = Math.round(Number(c?.pointsAllocated));
    const earnedRaw = Math.round(Number(c?.pointsEarned));
    const criterion = typeof c?.criterion === 'string' ? c.criterion.trim() : '';
    if (!criterion || !Number.isFinite(allocated) || !Number.isFinite(earnedRaw) || allocated < 0) continue;
    const earned = Math.min(allocated, Math.max(0, earnedRaw));
    checklist.push({
      criterion,
      pointsAllocated: allocated,
      pointsEarned: earned,
      status: earned === allocated ? 'passed' : earned === 0 ? 'missed' : 'partial',
      feedback: typeof c?.feedback === 'string' ? c.feedback.trim() : '',
    });
  }
  const checklistMax = checklist.reduce((s, c) => s + c.pointsAllocated, 0);
  const statedMax = Math.round(Number(raw?.maxScore));
  const statedScore = Number(raw?.score);
  const maxScore = Number.isFinite(statedMax) && statedMax > 0 ? statedMax : checklistMax;
  if (!maxScore || maxScore <= 0) throw new InvalidGradingOutput(`Task ${taskId} has no maximum score.`);

  const adjustments = readAdjustments(raw?.adjustments);
  let score: number;
  if (checklist.length > 0 && checklistMax === maxScore) {
    // The checklist covers the task, so the score is computed from it (plus whole-task deductions
    // and caps), whatever total the model stated.
    score = Math.min(
      maxScore,
      Math.max(0, checklist.reduce((s, c) => s + c.pointsEarned, 0) + adjustments.reduce((s, a) => s + a.points, 0))
    );
  } else if (raw?.score !== undefined && raw?.score !== null && Number.isFinite(statedScore)) {
    score = Math.min(maxScore, Math.max(0, Math.round(statedScore)));
  } else {
    throw new InvalidGradingOutput(`Task ${taskId} has no score.`);
  }

  const performance: TaskSkill['performance'] = score === maxScore ? 'strong' : score >= maxScore * 0.5 ? 'adequate' : 'weak';
  const skills: TaskSkill[] = [];
  for (const s of Array.isArray(raw?.skills) ? raw.skills : []) {
    const canonical = canonicalizeSkill(typeof s === 'string' ? s : s?.skill, subject);
    if (canonical && !skills.some((x) => x.skill === canonical)) skills.push({ skill: canonical, performance });
  }
  if (skills.length === 0) {
    skills.push({ skill: inferSkillFromText(`${raw?.taskTitle || ''} ${raw?.correctApproach || ''}`, subject), performance });
  }

  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  return {
    taskId,
    taskTitle: str(raw?.taskTitle) || undefined,
    score,
    maxScore,
    status: 'completed',
    result: score === maxScore ? 'correct' : score > 0 ? 'partially_correct' : 'incorrect',
    skills,
    criteriaChecklist: checklist.length > 0 ? checklist : undefined,
    adjustments: adjustments.length > 0 ? adjustments : undefined,
    whatIsCorrect: str(raw?.whatIsCorrect),
    pointsLostExplanation: score === maxScore ? msg().noDeductions() : str(raw?.pointsLostExplanation),
    errorClassification:
      score === maxScore || str(raw?.errorClassification).toLowerCase() === 'none' ? 'None' : str(raw?.errorClassification) || 'other',
    correctApproach: str(raw?.correctApproach),
    alternativePaths: str(raw?.alternativePaths) || undefined,
  };
}

export async function gradeRevisionProblem(
  llm: LlmProvider,
  params: GradeRevisionRequestParams,
  hooks: PipelineHooks = {}
): Promise<RevisionGradingResult> {
  const usage = emptyUsage();
  const hvp = await resolveHvp(llm, params.hvpFile, { examKey: params.examKey, examId: params.examId }, usage, hooks);
  const student = await readDocument(llm, params.studentFile, 'student', 'your answer', usage, hooks, true);

  const parts: LlmPart[] = [
    { type: 'text', text: `# OFFICIAL ASSESSMENT CRITERIA (HVP)\n\n${transcriptToText(hvp)}` },
    { type: 'text', text: `# CANDIDATE'S REDONE ANSWER: TRANSCRIPTION\n\n${transcriptToText(student.transcript)}` },
  ];
  const images = pageImageParts(student.tiles);
  if (images.length > 0) parts.push({ type: 'text', text: "# CANDIDATE'S REDONE ANSWER: PAGE IMAGES" }, ...images);
  parts.push({
    type: 'text',
    text:
      (params.taskNumberHint
        ? `Grade task "${params.taskNumberHint}" only.`
        : 'Find the task or subtask number the candidate wrote on the page and grade that task.') +
      ' Reply with the JSON object described in your instructions.',
  });

  hooks.onStage?.('Grading your answer...');
  return generateJson(
    llm,
    { label: 'grade revision', system: buildRevisionSystemPrompt(params.subject), parts, reasoning: gradingReasoning(), maxOutputTokens: 24000 },
    usage,
    (parsed): RevisionGradingResult => {
      const subject: Subject = params.subject || (parsed?.subject === 'physics' ? 'physics' : 'math');
      const rawTasks = Array.isArray(parsed?.tasks) ? parsed.tasks : [];
      if (rawTasks.length === 0) throw new InvalidGradingOutput('The reply contains no graded task.');
      const tasks = rawTasks.map((t: any, i: number) => normalizeRevisionTask(t, i, subject, params.taskNumberHint));
      const confidence = String(parsed?.confidence || '').toLowerCase();
      return {
        id: newId('rev'),
        createdAt: new Date().toISOString(),
        subject,
        taskLabel: (typeof parsed?.taskLabel === 'string' && parsed.taskLabel.trim()) || params.taskNumberHint || `Task ${tasks[0].taskId}`,
        totalScore: tasks.reduce((s: number, t: GradedRevisionTask) => s + t.score, 0),
        maxScore: tasks.reduce((s: number, t: GradedRevisionTask) => s + t.maxScore, 0),
        tasks,
        rawReport: JSON.stringify(parsed, null, 2),
        confidence: confidence === 'low' ? 'Low' : confidence === 'medium' ? 'Medium' : 'High',
        confidenceNotes: typeof parsed?.confidenceNotes === 'string' ? parsed.confidenceNotes : undefined,
      };
    }
  );
}

// ---------------------------------------------------------------------------------------------
// Hint ladder
// ---------------------------------------------------------------------------------------------

export function normalizeHintLadder(
  parsed: any,
  params: { taskLabel?: string; stuckContext?: string; subject: Subject }
): HintLadderResult {
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  // Each tier must come from the model; a missing tier is not replaced by generic text.
  const required: [string, string][] = [
    ['tier1.nudge', str(parsed?.tier1?.nudge)],
    ['tier2.draftAnalysis', str(parsed?.tier2?.draftAnalysis)],
    ['tier3.guidingQuestion', str(parsed?.tier3?.guidingQuestion)],
    ['tier4.nextStepAction', str(parsed?.tier4?.nextStepAction)],
  ];
  const missing = required.filter(([, value]) => !value).map(([name]) => name);
  if (missing.length > 0) throw new InvalidGradingOutput(`The hint reply is missing ${missing.join(', ')}.`);
  if (typeof parsed?.tier2?.isWorkCorrectSoFar !== 'boolean') {
    throw new InvalidGradingOutput('The hint reply does not say whether the work so far is correct.');
  }

  return {
    id: newId('hint'),
    createdAt: new Date().toISOString(),
    taskLabel: str(parsed?.taskLabel) || params.taskLabel || 'Problem',
    subject: params.subject,
    userStuckContext: params.stuckContext,
    tier1: {
      title: str(parsed.tier1.title) || 'Gentle Nudge (Suunta / Teoria)',
      concept: str(parsed.tier1.concept),
      nudge: str(parsed.tier1.nudge),
    },
    tier2: {
      title: str(parsed.tier2.title) || 'Sanity Check (Oman luonnoksen tarkistus)',
      isWorkCorrectSoFar: parsed.tier2.isWorkCorrectSoFar,
      hasSlip: parsed.tier2.hasSlip === true,
      draftAnalysis: str(parsed.tier2.draftAnalysis),
    },
    tier3: {
      title: str(parsed.tier3.title) || 'Guiding Question (Sokraattinen vinkki)',
      guidingQuestion: str(parsed.tier3.guidingQuestion),
      thinkingFocus: str(parsed.tier3.thinkingFocus),
    },
    tier4: {
      title: str(parsed.tier4.title) || 'Next Step Only (Seuraava välivaihe)',
      nextStepAction: str(parsed.tier4.nextStepAction),
      nextStepFormula: str(parsed.tier4.nextStepFormula),
      encouragement: str(parsed.tier4.encouragement),
    },
    fullSolution:
      str(parsed?.fullSolution?.finalAnswer) || str(parsed?.fullSolution?.keyDerivation)
        ? { finalAnswer: str(parsed.fullSolution.finalAnswer), keyDerivation: str(parsed.fullSolution.keyDerivation) }
        : undefined,
  };
}

export async function generateHintLadder(
  llm: LlmProvider,
  params: GenerateHintLadderParams,
  hooks: PipelineHooks = {}
): Promise<HintLadderResult> {
  const usage = emptyUsage();
  const subject: Subject = params.subject || 'math';
  const hvp = await resolveHvp(llm, params.hvpFile, { examKey: params.examKey, examId: params.examId }, usage, hooks);
  const draft = params.studentFile
    ? await readDocument(llm, params.studentFile, 'student', 'your draft', usage, hooks, true)
    : undefined;

  const parts: LlmPart[] = [{ type: 'text', text: `# OFFICIAL ASSESSMENT CRITERIA (HVP)\n\n${transcriptToText(hvp)}` }];
  if (draft) {
    parts.push({ type: 'text', text: `# STUDENT'S DRAFT: TRANSCRIPTION\n\n${transcriptToText(draft.transcript)}` });
    const images = pageImageParts(draft.tiles);
    if (images.length > 0) parts.push({ type: 'text', text: "# STUDENT'S DRAFT: PAGE IMAGES" }, ...images);
  }
  const typed = (params.studentText || '').trim();
  if (typed) parts.push({ type: 'text', text: `# STUDENT'S DRAFT: TYPED NOTES\n\n${typed}` });

  parts.push({
    type: 'text',
    text:
      'Generate the progressive 4-tier hint ladder for this problem.\n' +
      (params.taskLabel ? `Target task: ${params.taskLabel}\n` : '') +
      (params.stuckContext ? `Where the student says they are stuck: "${params.stuckContext}"\n` : '') +
      (!draft && !typed
        ? 'The student has not provided any work. In tier 2, set "isWorkCorrectSoFar" to true and "hasSlip" to false, and say in "draftAnalysis" that no work was provided to check.\n'
        : '') +
      `Write every hint text, including the tier titles, in ${feedbackLanguage()}.\n` +
      'Reply with the JSON object described in your instructions.',
  });

  hooks.onStage?.('Preparing your hints...');
  return generateJson(
    llm,
    { label: 'hint ladder', system: getHintLadderSystemPrompt(subject), parts, reasoning: gradingReasoning(), maxOutputTokens: 16000 },
    usage,
    (parsed) => normalizeHintLadder(parsed, { taskLabel: params.taskLabel, stuckContext: params.stuckContext, subject })
  );
}

// ---------------------------------------------------------------------------------------------
// Mistake review
// ---------------------------------------------------------------------------------------------

export async function reviewMistakes(
  llm: LlmProvider,
  exam: GradedExam,
  requestedTasks: { taskId?: string }[]
): Promise<MistakeReviewResult> {
  const usage = emptyUsage();
  // Only task ids are taken from the request; the task data itself comes from the stored exam.
  const wanted = new Set(requestedTasks.map((t) => String(t?.taskId ?? '')));
  const tasks = (exam.tasks || []).filter((t) => wanted.has(t.taskId));
  if (tasks.length === 0) return { reviews: [] };

  const hvp = exam.grading?.hvpSha256 ? loadCachedTranscript(exam.grading.hvpSha256, 'hvp', llm.model) : null;
  const student = exam.grading?.studentSha256 ? loadCachedTranscript(exam.grading.studentSha256, 'student', llm.model) : null;

  const parts: LlmPart[] = [];
  if (hvp) parts.push({ type: 'text', text: `# OFFICIAL ASSESSMENT CRITERIA (HVP)\n\n${transcriptToText(hvp)}` });
  if (student) parts.push({ type: 'text', text: `# CANDIDATE'S SUBMISSION: TRANSCRIPTION\n\n${transcriptToText(student)}` });
  const slim = tasks.map((t: ExamTask) => ({
    taskId: t.taskId,
    title: t.title,
    score: t.score,
    maxScore: t.maxScore,
    criteria: t.criteria,
    adjustments: t.adjustments,
    errors: t.errors,
    gradingExplanation: t.gradingExplanation,
  }));
  parts.push({
    type: 'text',
    text:
      `EXAM: ${exam.exam.subject === 'math' ? 'Long Mathematics' : 'Physics'}, ${exam.exam.season} ${exam.exam.year}\n\n` +
      `The candidate lost points in these tasks. Their grading:\n${JSON.stringify(slim, null, 2)}\n\n` +
      (hvp
        ? 'Base "correctSolution" on the assessment criteria above.'
        : 'The assessment criteria are not available. Base "correctSolution" only on the grading notes and standard methods, and do not present it as the official solution.') +
      '\nProvide "reviews" for each task listed and the "actionPlan". "primaryLeak" must be the task with the most points lost. ' +
      `Write every text field in ${feedbackLanguage()}. Reply with the JSON object described in your instructions.`,
  });

  return generateJson(
    llm,
    { label: 'mistake review', system: getMistakeReviewSystemPrompt(), parts, reasoning: 'low', maxOutputTokens: 16000 },
    usage,
    (parsed): MistakeReviewResult => {
      const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
      const reviews: MistakeReviewItem[] = (Array.isArray(parsed?.reviews) ? parsed.reviews : [])
        .map((r: any) => ({
          taskId: normalizeTaskId(r?.taskId),
          studentMistake: str(r?.studentMistake),
          correctSolution: str(r?.correctSolution),
          underlyingSkill: str(r?.underlyingSkill),
          conciseTakeaway: str(r?.conciseTakeaway),
        }))
        .filter((r: MistakeReviewItem) => wanted.has(r.taskId) && r.studentMistake && r.correctSolution);
      if (reviews.length === 0) throw new InvalidGradingOutput('The reply contains no usable task review.');

      const p = parsed?.actionPlan;
      const directives = (v: unknown) => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);
      let actionPlan: PostExamActionPlan | undefined;
      if (p && str(p?.examinationRule) && directives(p?.tonightPhase?.directives).length && directives(p?.tomorrowPhase?.directives).length) {
        // The points lost are taken from the stored grading, not from the model.
        const worst = [...tasks].sort((a, b) => b.maxScore - b.score - (a.maxScore - a.score))[0];
        const leakId = normalizeTaskId(p?.primaryLeak?.taskId);
        const leakTask = tasks.find((t) => t.taskId === leakId) || worst;
        actionPlan = {
          primaryLeak: {
            taskId: leakTask.taskId,
            pointsLost: leakTask.maxScore - leakTask.score,
            skill: str(p?.primaryLeak?.skill),
            briefDiagnosis: str(p?.primaryLeak?.briefDiagnosis),
          },
          tonightPhase: { timeLimitMinutes: 10, directives: directives(p.tonightPhase.directives) },
          tomorrowPhase: { timeLimitMinutes: 30, directives: directives(p.tomorrowPhase.directives) },
          examinationRule: str(p.examinationRule),
        };
      }
      return { reviews, actionPlan };
    }
  );
}

// ---------------------------------------------------------------------------------------------
// Exam catalogue for the task recommender
// ---------------------------------------------------------------------------------------------

export function normalizeCatalogue(parsed: any, subjectHint?: Subject): ParsedExamMetadata {
  if (!Array.isArray(parsed?.tasks) || parsed.tasks.length === 0) {
    throw new InvalidGradingOutput('The reply lists no tasks.');
  }
  const examSubject: Subject = subjectHint || (parsed.examSubject === 'physics' ? 'physics' : 'math');
  const tasks: ParsedExamTask[] = parsed.tasks.map((t: any, index: number) => {
    const taskId = normalizeTaskId(t?.taskId) || String(index + 1);
    const skills = (Array.isArray(t?.skills) ? t.skills : [])
      .map((s: unknown) => canonicalizeSkill(String(s), examSubject))
      .filter((s: string | null, i: number, all: (string | null)[]): s is string => !!s && all.indexOf(s) === i);
    const maxPoints = Math.round(Number(t?.maxPoints));
    return {
      taskId,
      taskTitle: (typeof t?.taskTitle === 'string' && t.taskTitle.trim()) || `Tehtävä ${taskId}`,
      section: ['A', 'B1', 'B2'].includes(t?.section) ? t.section : 'general',
      maxPoints: Number.isFinite(maxPoints) && maxPoints > 0 ? maxPoints : examSubject === 'physics' ? 15 : 12,
      skills: skills.length > 0 ? skills : ['general'],
      summary: (typeof t?.summary === 'string' && t.summary.trim()) || 'YTL-koetehtävä.',
      estimatedDifficulty: ['standard', 'challenging', 'advanced'].includes(t?.estimatedDifficulty) ? t.estimatedDifficulty : 'standard',
      taskStatementSnippet: typeof t?.taskStatementSnippet === 'string' ? t.taskStatementSnippet : undefined,
    };
  });
  const year = Math.round(Number(parsed.examYear));
  return {
    examSubject,
    examYear: Number.isFinite(year) && year > 1900 ? year : undefined,
    examSeason: parsed.examSeason === 'autumn' ? 'autumn' : 'spring',
    examTitle: typeof parsed.examTitle === 'string' ? parsed.examTitle : undefined,
    tasks,
  };
}

export async function parseExamPdf(
  llm: LlmProvider,
  pdfBuffer: Buffer,
  subjectHint?: Subject,
  hooks: PipelineHooks = {}
): Promise<ParsedExamMetadata> {
  const usage = emptyUsage();
  const paper = await readDocument(
    llm,
    { fieldname: 'examPdf', originalname: 'exam.pdf', mimetype: 'application/pdf', buffer: pdfBuffer },
    'exam',
    'the examination paper',
    usage,
    hooks
  );
  return generateJson(
    llm,
    {
      label: 'exam catalogue',
      system: CATALOGUE_SYSTEM_PROMPT,
      parts: [
        { type: 'text', text: `# EXAMINATION PAPER\n\n${transcriptToText(paper.transcript)}` },
        { type: 'text', text: buildCataloguePrompt(subjectHint) },
      ],
      reasoning: 'low',
      maxOutputTokens: 16000,
    },
    usage,
    (parsed) => normalizeCatalogue(parsed, subjectHint)
  );
}

export { sha256Hex };
