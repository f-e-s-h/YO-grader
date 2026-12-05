export type Subject = 'math' | 'physics' | 'chemistry';

export interface TaskSkill {
  skill: string;
  performance: 'strong' | 'adequate' | 'weak';
}

export type TaskStatus = 'completed' | 'incomplete' | 'not_attempted';
export type TaskResult = 'correct' | 'partially_correct' | 'incorrect' | null;
export type ConfidenceLevel = 'Low' | 'Medium' | 'High';

/** One graded task that counts towards a skill, as listed under that skill in the Skills view. */
export interface SkillEvidenceItem {
  id: string;
  sourceTitle: string;
  score: number;
  maxScore: number;
  percentage: number;
  date: string;
  notes?: string;
}

export interface SkillStat {
  skill: string;
  subject: Subject;
  averagePerformance: number; // percentage 0-100
  observations: number;
  confidence: ConfidenceLevel;
  statusType: 'weak_performance' | 'insufficient_evidence' | 'solid_performance';
  recentEvidences?: SkillEvidenceItem[];
}

/** One HVP criterion and how many of its points the answer earned. */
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
  criteriaChecklist?: RevisionCriterionItem[];
  whatIsCorrect: string;
  pointsLostExplanation?: string;
  errorClassification?: string;
  correctApproach: string;
  alternativePaths?: string; // Notes on alternative acceptable YTL solution methods
}

/**
 * A graded answer, as saved in data/revisions.json. New grades come from the Valkolakki
 * extension (one task each); older ones may come from the removed upload flow.
 */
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
  /** Where the graded work came from: an uploaded file (older grades) or a typed answer on Valkolakki. */
  source?: 'upload' | 'valkolakki';
  /** Typed-answer metadata, e.g. "FI – Kemia, 26.3.2025", "valkolakki:kemia/kevat-2025", "Lopulliset". */
  examTitle?: string;
  examKey?: string;
  hvpVersion?: string;
}
