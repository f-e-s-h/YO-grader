export type Subject = 'math' | 'physics';
export type Season = 'spring' | 'autumn';

export interface ExamHeader {
  subject: Subject;
  year: number;
  season: Season;
  score: number;
  maxScore: number;
  percentage: number;
}

export interface TaskError {
  category: string;
  pointsLost: number;
  description: string;
}

export interface TaskSkill {
  skill: string;
  performance: 'strong' | 'adequate' | 'weak';
}

export type TaskStatus = 'completed' | 'incomplete' | 'not_attempted';
export type TaskResult = 'correct' | 'partially_correct' | 'incorrect' | null;

/** One scoring item of the official criteria and what the answer earned for it. */
export interface TaskCriterion {
  description: string;
  maxPoints: number;
  awardedPoints: number;
  comment?: string;
}

/** A deduction or cap that applies to the task as a whole (e.g. precision, "at most 7 p"). */
export interface TaskAdjustment {
  reason: string;
  /** Signed; negative for deductions. */
  points: number;
}

export interface ExamTask {
  taskId: string;
  score: number;
  maxScore: number;
  status: TaskStatus;
  result: TaskResult;
  errors: TaskError[];
  skills: TaskSkill[];
  gradingExplanation: string;
  /** Present when the task was graded with the structured (criterion-level) pipeline. */
  title?: string;
  criteria?: TaskCriterion[];
  adjustments?: TaskAdjustment[];
  correctApproach?: string;
  confidence?: ConfidenceLevel;
  confidenceNote?: string;
  /** Scores from each independent grading run, when the exam was graded more than once. */
  runScores?: number[];
  /** True when the result should be checked by hand (runs disagreed, arithmetic did not add up, unreadable work). */
  needsReview?: boolean;
  reviewReasons?: string[];
}

/** How an exam was graded: provider, cost and the documents used. */
export interface GradingInfo {
  provider: string;
  model: string;
  runs: number;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  durationSeconds: number;
  /** SHA-256 of the uploaded documents, used to find their stored transcripts again. */
  hvpSha256?: string;
  studentSha256?: string;
  examSha256?: string;
  solutionSha256?: string;
}

export interface AutoGradedSection {
  score: number;
  maxScore: number;
  title?: string;
  notes?: string;
}

export interface GradedExam {
  id: string;
  exam: ExamHeader;
  tasks: ExamTask[];
  createdAt: string;
  autoGradedSection?: AutoGradedSection;
  lowConfidence?: boolean;
  lowConfidenceReason?: string;
  rawReport?: string;
  reviews?: MistakeReviewItem[];
  actionPlan?: PostExamActionPlan;
  grading?: GradingInfo;
}

export interface MistakeReviewItem {
  taskId: string;
  studentMistake: string;
  correctSolution: string;
  underlyingSkill: string;
  conciseTakeaway: string;
}

export interface PostExamActionPlan {
  primaryLeak: {
    taskId: string;
    pointsLost: number;
    skill: string;
    briefDiagnosis: string;
  };
  tonightPhase: {
    timeLimitMinutes: number;
    directives: string[];
  };
  tomorrowPhase: {
    timeLimitMinutes: number;
    directives: string[];
  };
  examinationRule: string;
}

export interface MistakeReviewResult {
  reviews: MistakeReviewItem[];
  actionPlan?: PostExamActionPlan;
}

export interface GradingJobStatus {
  jobId: string;
  status: 'processing' | 'completed' | 'failed';
  stage?: string;
  elapsedSeconds?: number;
  exam?: GradedExam;
  error?: string;
}

export type ConfidenceLevel = 'Low' | 'Medium' | 'High';

export interface SkillEvidenceItem {
  id: string;
  type: 'exam' | 'revision';
  sourceTitle: string;
  score: number;
  maxScore: number;
  percentage: number;
  date: string;
  deltaVerdict?: string;
  notes?: string;
}

export interface SkillStat {
  skill: string;
  subject: Subject;
  averagePerformance: number; // percentage 0-100
  observations: number;
  confidence: ConfidenceLevel;
  statusType: 'weak_performance' | 'insufficient_evidence' | 'solid_performance';
  examObservations?: number;
  revisionObservations?: number;
  recentEvidences?: SkillEvidenceItem[];
}

export interface RevisionCriterionItem {
  criterion: string;
  pointsAllocated: number;
  pointsEarned: number;
  status: 'passed' | 'missed' | 'partial';
  feedback: string;
}

export interface GradedRevisionTask {
  taskId: string;
  taskTitle?: string;
  score: number;
  maxScore: number;
  status: TaskStatus;
  result: TaskResult;
  skills: TaskSkill[];
  deltaVerdict?: string; // Evaluates whether the revision successfully fixed the student's previous defect
  criteriaChecklist?: RevisionCriterionItem[];
  /** Deductions or caps that apply to the task as a whole (e.g. "at most 7 p if ..."). */
  adjustments?: TaskAdjustment[];
  whatIsCorrect: string;
  pointsLostExplanation?: string;
  errorClassification?: string;
  correctApproach: string;
  alternativePaths?: string; // Notes on alternative acceptable YTL solution methods
}

export interface RevisionGradingResult {
  id: string;
  createdAt: string;
  subject?: Subject;
  taskLabel?: string;
  totalScore: number;
  maxScore: number;
  tasks: GradedRevisionTask[];
  rawReport?: string;
  confidence: 'High' | 'Medium' | 'Low';
  confidenceNotes?: string;
}

export interface RevisionJobStatus {
  jobId: string;
  status: 'processing' | 'completed' | 'failed';
  stage?: string;
  elapsedSeconds?: number;
  revision?: RevisionGradingResult;
  error?: string;
}

export interface HintTier1 {
  title: string;
  concept: string;
  nudge: string;
}

export interface HintTier2 {
  title: string;
  isWorkCorrectSoFar: boolean;
  hasSlip: boolean;
  draftAnalysis: string;
}

export interface HintTier3 {
  title: string;
  guidingQuestion: string;
  thinkingFocus: string;
}

export interface HintTier4 {
  title: string;
  nextStepAction: string;
  nextStepFormula: string;
  encouragement: string;
}

export interface FullSolutionReveal {
  finalAnswer: string;
  keyDerivation: string;
}

export interface HintLadderResult {
  id: string;
  createdAt: string;
  taskLabel: string;
  subject: Subject;
  userStuckContext?: string;
  tier1: HintTier1;
  tier2: HintTier2;
  tier3: HintTier3;
  tier4: HintTier4;
  fullSolution?: FullSolutionReveal;
}

export interface HintJobStatus {
  jobId: string;
  status: 'processing' | 'completed' | 'failed';
  stage?: string;
  elapsedSeconds?: number;
  result?: HintLadderResult;
  error?: string;
}

export type ExamTaskSection = 'A' | 'B1' | 'B2' | 'general';
export type TaskDifficulty = 'standard' | 'challenging' | 'advanced';

export interface ParsedExamTask {
  taskId: string;
  taskTitle: string;
  section: ExamTaskSection;
  maxPoints: number;
  skills: string[];
  summary: string;
  estimatedDifficulty?: TaskDifficulty;
  taskStatementSnippet?: string;
}

export interface ParsedExamMetadata {
  examSubject: Subject;
  examYear?: number;
  examSeason?: Season;
  examTitle?: string;
  tasks: ParsedExamTask[];
}

export type RecommendationTier = 'critical_weakness' | 'blind_spot' | 'refinement' | 'mastered';

export interface RecommendedTaskMatch {
  task: ParsedExamTask;
  priorityScore: number; // 0 - 100
  tier: RecommendationTier;
  targetSkill: string;
  targetSkillLabel: string;
  reason: string;
  studentSkillScore: number;
  studentObservations: number;
  studentConfidence: ConfidenceLevel;
}

