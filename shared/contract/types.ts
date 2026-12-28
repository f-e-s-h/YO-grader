export type Subject = 'math' | 'physics' | 'chemistry';

export interface TaskSkill {
  skill: string;
  performance: 'strong' | 'adequate' | 'weak';
}

export type TaskStatus = 'completed' | 'incomplete' | 'not_attempted';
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
  /** T14 (0.6.0): the grade behind this row, to link to `#/answers/<id>`. Filled by `@domain`; read by the app. */
  revisionId?: string;
  /** T14 (0.6.0): the task's number and its exam's title, so the app can title the row in the UI language. */
  taskId?: string;
  examTitle?: string;
}

export interface SkillStat {
  skill: string;
  subject: Subject;
  averagePerformance: number; // percentage 0-100
  observations: number;
  confidence: ConfidenceLevel;
  statusType: 'weak_performance' | 'insufficient_evidence' | 'solid_performance';
  recentEvidences: SkillEvidenceItem[];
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
  skills: TaskSkill[];
  criteriaChecklist?: RevisionCriterionItem[];
  whatIsCorrect: string;
  pointsLostExplanation?: string;
  /** One of `ERROR_CLASSES` on grades made from Round 2 on; older grades may hold any string. */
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
  /** T1 (0.2.0): the answer, task text and HVP that were graded. Missing on grades made before Round 2. */
  submission?: RevisionSubmission;
  /** T2 (0.2.0): earlier grades of the same task that this grade replaced, oldest first. Missing when none. */
  attempts?: RevisionAttempt[];
  /** T3 (0.2.0): which model graded. Missing on grades made before Round 2. */
  grader?: GraderInfo;
  /** T13 (0.6.0): the student's own correction of a wrong grade. Missing when none; the model's score stays as it was. */
  correction?: GradeCorrection;
  /**
   * T13 (0.6.0): when the grade was last changed after it was made (ISO 8601), e.g. by a correction or its removal.
   * Filled by the server; sync keeps the copy with the newest `updatedAt`, or `createdAt` when it is missing.
   */
  updatedAt?: string;
}

// ---------------------------------------------------------------------------------------------------------------
// Added between Round 1 and Round 2 (contract 0.2.0, items T1–T10 of docs/plan/IMPROVEMENTS.md). All additive.
// ---------------------------------------------------------------------------------------------------------------

/**
 * T1: what was graded, kept with the grade because Valkolakki deletes practice answers after a while.
 * Filled by the server (`toGradingResult`) from the `POST /api/grade-answer` body; read by the app's GradeDetail.
 * Pasted images are never stored, only their count.
 */
export interface RevisionSubmission {
  /** The student's answer as sent by the extension (equations as LaTeX). */
  answerText: string;
  /** The task text. */
  questionText: string;
  /** The HVP (hyvän vastauksen piirteet) the answer was graded against. */
  hvpText: string;
  /** Which HVP was open, e.g. "Alustavat" or "Lopulliset". */
  hvpVersion?: string;
  /** How many pasted screenshots were sent with the answer (0 when none). */
  imageCount: number;
  /**
   * 0.2.1: the max points the extension read from the task's title on the page ("12 p." → 12). Missing when the
   * page had none (the model then took the maximum from the HVP) and on grades made before 0.2.1.
   */
  pageMaxScore?: number;
  /**
   * T17 (0.6.0): the math level and feedback language of the grading request, so the app can ask for the same grade
   * again. Filled by the server; missing on older grades and, for `mathLevel`, outside math.
   */
  mathLevel?: 'pitka' | 'lyhyt';
  language?: 'fi' | 'en';
}

/**
 * T2: one earlier grade of the same task, kept when a regrade replaces it. Filled by the server's storage on
 * regrade; read by the app ("Attempt 3: 4 → 7 → 9 p"). Skills counts only the latest grade, never these.
 */
export interface RevisionAttempt {
  /** When that earlier grade was made (ISO 8601). */
  createdAt: string;
  totalScore: number;
  maxScore: number;
  /**
   * T22 (0.6.0): whether the answer that replaced this attempt was a different one; false is a regrade of the same
   * answer. Filled by the server's storage; missing when it can't tell (an older grade, or answers with images).
   */
  answerChanged?: boolean;
  /**
   * T16 (0.9.0): what that grade cost (`GraderUsage.costUsd`), so the totals still count it after a regrade. Filled by
   * the server's storage; read by `@domain`. Missing when it wasn't known.
   */
  costUsd?: number;
}

/** T3: the AI services that can grade. */
export type GraderProvider = 'DeepSeek' | 'Gemini';

/** T3: which model made a grade. Filled by the server from the attempt that succeeded; read by the app and panel. */
export interface GraderInfo {
  provider: GraderProvider;
  /** The model id as sent to the provider, e.g. "deepseek-v4-pro" or "gemini-2.5-flash". */
  model: string;
  /** How long the successful model call took, in milliseconds. */
  durationMs: number;
  /** T16 (0.6.0): the tokens the successful model call used. Missing on older grades. */
  usage?: GraderUsage;
}

/**
 * T4: the one list of error types for `GradedRevisionTask.errorClassification`. `None` means no points were lost.
 * The prompts list these values to the model; the server maps any other value to `other` (new and old grades);
 * the app and the extension show a human label for each. The field itself stays `string`, because grades saved
 * before Round 2 may hold anything.
 */
export const ERROR_CLASSES = [
  'None',
  'calculation_error',
  'conceptual_error',
  'notation_error',
  'missing_justification',
  'incomplete',
  'precision_error',
  'units_error',
  'reasoning_error',
  'other',
] as const;

/** T4: one value of `ERROR_CLASSES`. */
export type ErrorClass = (typeof ERROR_CLASSES)[number];

/** The body of every failed API response (4xx or 5xx): a readable message, shown as-is. */
export interface ApiErrorResponse {
  success: false;
  error: string;
}

/**
 * T5: query of `GET /api/revisions/by-task?examKey=<examKey>&questionId=<questionId>`. Both are required and
 * match a saved grade's `examKey` and its first task's `taskId` (the `questionId` the extension graded).
 */
export interface RevisionByTaskQuery {
  examKey: string;
  questionId: string;
}

/**
 * T5: response of `GET /api/revisions/by-task`: 200 with the newest matching grade, or 404 (no grade for that
 * task) / 400 (missing query) with `ApiErrorResponse`. Used by the extension to restore a grade after a browser
 * restart.
 */
export type RevisionByTaskResponse = { success: true; revision: RevisionGradingResult } | ApiErrorResponse;

/**
 * T7: one point of a progress line, oldest first in any list. Computed by `@domain` from saved grades; drawn by
 * the app's trend chart.
 */
export interface ProgressPoint {
  /** When the grade was made (the grade's `createdAt`, ISO 8601). */
  date: string;
  /** This point's own result, 0–100. */
  percentage: number;
  /** Mean of this point and the points before it inside the domain's window, 0–100. */
  rollingAverage: number;
  /** The grade this point comes from, to link to `#/answers/<id>`. */
  revisionId?: string;
}

/** T7: which way a skill is going. `insufficient_data` when there are too few points to tell. */
export type TrendDirection = 'up' | 'down' | 'flat' | 'insufficient_data';

/** T7: how one skill has changed over time (the app's per-skill trend arrows). */
export interface SkillTrend {
  skill: string;
  subject: Subject;
  /** The skill's results over time, oldest first. */
  points: ProgressPoint[];
  direction: TrendDirection;
  /** Last rolling average minus the first, in percentage points; 0 when `insufficient_data`. */
  change: number;
}

/** T7: the per-subject progress line (the app's trend chart). */
export interface SubjectProgress {
  subject: Subject;
  /** One point per grade, oldest first. */
  points: ProgressPoint[];
}

/** T9: the backup file written by `GET /api/export` and read by `POST /api/import`. */
export interface ExportFile {
  /** The file format's version. Bump only with a new, incompatible format. */
  version: 1;
  /** When the file was written (ISO 8601). */
  exportedAt: string;
  /** The YO Grader version that wrote the file (`package.json` version). */
  appVersion?: string;
  /** Every saved grade, as in `data/revisions.json`. */
  revisions: RevisionGradingResult[];
}

/**
 * T9: response of `POST /api/import` (body: an `ExportFile`). Grades are merged by `id`: a new id is `added`; an
 * existing id is `replaced` when the imported grade is newer (`createdAt`), otherwise `kept`. A file that fails
 * validation is a 400 `ApiErrorResponse` and nothing is imported.
 */
export type ImportResponse = { success: true; added: number; replaced: number; kept: number } | ApiErrorResponse;

/**
 * T10: response of `GET /api/health`. `providers` says which API keys are set, never their values. Read by the
 * app's Setup check page and the extension's Options page.
 */
export interface HealthResponse {
  status: 'ok';
  /** The YO Grader version (`package.json` version). */
  version: string;
  providers: { deepseek: boolean; gemini: boolean };
  /** Server time (ISO 8601). Sent before contract 0.2.0 and may still be. */
  timestamp?: string;
  /** 0.4.0: how YO Grader was installed. */
  installKind?: InstallKind;
  /**
   * 0.4.0: the version in `extension/manifest.json` on disk (portable only). The extension reloads itself when this
   * is newer than the version it runs.
   */
  extensionVersion?: string;
}

// ---------------------------------------------------------------------------------------------------------------
// 0.2.1: Report a problem. Additive.
// ---------------------------------------------------------------------------------------------------------------

/** Where a problem report was sent from: the app's grade page or the extension's panel on Valkolakki. */
export type BugReportSource = 'app' | 'panel';

/**
 * Body of `POST /api/bug-report`. The server appends the note and the grade's debug info (`formatDebugInfo` in
 * `@domain/debugInfo`) to `data/bug-reports.txt`. `revisionId` is missing when there is no grade, e.g. grading failed.
 */
export interface BugReportRequest {
  /** What went wrong, in the student's words. Required, at most 5000 characters. */
  note: string;
  source: BugReportSource;
  revisionId?: string;
  context?: BugReportContext;
}

/** Extra facts the sender knows and the saved grade doesn't. All optional. */
export interface BugReportContext {
  /** The Valkolakki page the panel was on. */
  pageUrl?: string;
  /** `extension/manifest.json` version. */
  extensionVersion?: string;
  /** The error the panel showed, when grading failed. */
  error?: string;
  /** The UI language, 'fi' or 'en'. */
  uiLanguage?: string;
}

/**
 * Response of `POST /api/bug-report`: the text that was saved (to copy and paste) and the file it went to, relative
 * to the app folder. A bad body is a 400 `ApiErrorResponse` and nothing is saved.
 */
export type BugReportResponse = { success: true; reportText: string; file: string } | ApiErrorResponse;

// ---------------------------------------------------------------------------------------------------------------
// 0.3.0: sync between computers through a shared folder (Google Drive). Additive.
// ---------------------------------------------------------------------------------------------------------------

/** A grade deleted on one computer, so the other computers delete it too and it never comes back. */
export interface SyncDeletion {
  id: string;
  /** When it was deleted (ISO 8601). */
  deletedAt: string;
  /**
   * The deleted grade's own `createdAt`, `examKey` and task id, when it was a Valkolakki grade: older grades of the
   * same task (folded into its attempts on this computer) are dropped on the other computers too.
   */
  createdAt?: string;
  examKey?: string;
  taskId?: string;
}

/**
 * One computer's sync file, `<folder>/<name>_<id>.yograder-sync.json`. Each computer writes only its own file and
 * reads the others', so the drive never sees two computers edit the same file.
 */
export interface SyncFile {
  format: 1;
  deviceId: string;
  /** The computer's name (its hostname), shown on the other computer's Setup page. */
  deviceName: string;
  appVersion?: string;
  /** When this file was written (ISO 8601). */
  updatedAt: string;
  /** Every grade on that computer, as in its `data/revisions.json`. */
  revisions: RevisionGradingResult[];
  deleted: SyncDeletion[];
}

/** A folder sync could use, found on this computer, e.g. `{ label: 'Google Drive', path: 'G:\\Oma Drive' }`. */
export interface SyncFolderCandidate {
  label: string;
  path: string;
}

/** A computer that takes part in sync, read from its sync file. */
export interface SyncDevice {
  name: string;
  updatedAt: string;
  revisionCount: number;
  /** True for this computer. */
  current: boolean;
}

/** What the last sync changed in this computer's grades. */
export interface SyncChangeCounts {
  added: number;
  updated: number;
  removed: number;
}

/** Response body of `GET /api/sync` and the other sync routes: the Setup page's sync card. */
export interface SyncStatus {
  enabled: boolean;
  /** The sync folder (the `YO Grader` folder inside the drive) when enabled. */
  folder?: string;
  /** This computer's name. */
  deviceName: string;
  /** When the last sync finished (ISO 8601). */
  lastSyncAt?: string;
  lastResult?: SyncChangeCounts;
  /** Why the last sync failed, e.g. the folder is gone. */
  error?: string;
  /** Problems that didn't stop the sync, e.g. another computer's file couldn't be read yet. */
  warnings?: string[];
  /** This computer and the others found in the folder. */
  devices: SyncDevice[];
  /** Folders found on this computer that sync could use (Google Drive). */
  candidates: SyncFolderCandidate[];
}

/** Body of `POST /api/sync/enable`: the folder to sync through, e.g. `G:\\Oma Drive`. */
export interface SyncEnableRequest {
  folder: string;
}

/** Response of `GET /api/sync`, `POST /api/sync/enable`, `/now` and `/disable`. */
export type SyncResponse = { success: true; status: SyncStatus } | ApiErrorResponse;

// ---------------------------------------------------------------------------------------------------------------
// 0.4.0: self-update of the portable build (T11). Additive.
// ---------------------------------------------------------------------------------------------------------------

/** How YO Grader was installed: the portable Windows zip (updates itself) or a git checkout (`git pull`). */
export type InstallKind = 'portable' | 'source';

/** `fix`: same major and minor version, higher patch (0.4.1 → 0.4.2). `feature`: higher minor or major. */
export type UpdateKind = 'fix' | 'feature';

/** One file of a release, as listed in `latest.json`. */
export interface ReleaseFile {
  /** The asset's file name on the GitHub release. */
  file: string;
  size: number;
  /** Lowercase hex SHA-256 of the file. */
  sha256: string;
}

/**
 * `latest.json`, attached to every GitHub release by `tools/build-portable.mjs` and read by the portable server at
 * `https://github.com/<repo>/releases/latest/download/latest.json`.
 */
export interface LatestReleaseManifest {
  format: 1;
  /** The release's version, without the `v`, e.g. `0.4.2`. */
  version: string;
  /** ISO 8601. */
  publishedAt: string;
  /** Short release notes (plain text or markdown). */
  notes?: string;
  /** The Node.js version in the release's `runtime\node.exe`, e.g. `22.12.0`. */
  node: string;
  /** The small update zip: the app, prompts and extension, no runtime. */
  update: ReleaseFile;
  /** The full portable zip, for new installs and for a Node.js change. */
  full: ReleaseFile;
}

/** The newest release the server found. */
export interface AvailableRelease {
  version: string;
  kind: UpdateKind;
  notes?: string;
  publishedAt?: string;
  /** The release page on GitHub. */
  url: string;
}

/** Body of `GET /api/update` and the other update routes: the update banner and the Setup page's Updates card. */
export interface UpdateStatus {
  /** The running version. */
  current: string;
  installKind: InstallKind;
  /** `staged`: an update is downloaded and checked, ready to install. */
  state: 'idle' | 'checking' | 'downloading' | 'staged' | 'error';
  /** A release newer than `current`, when one was found. */
  latest?: AvailableRelease;
  /** The update that is ready. `appliesOnStart`: it installs the next time YO Grader starts, with no click. */
  staged?: { version: string; kind: UpdateKind; appliesOnStart: boolean };
  /** When the last check finished (ISO 8601). */
  lastCheckedAt?: string;
  /** Why the last check or download failed. */
  error?: string;
  /** Fixes install by themselves (default true). Feature updates always wait for the Update button. */
  autoInstallFixes: boolean;
  /** False when the check is turned off (`UPDATE_CHECK=off` in `.env`). */
  checkEnabled: boolean;
  /** The GitHub releases page, e.g. `https://github.com/f-e-s-h/yo-grader/releases` (portable only). */
  releasesUrl?: string;
  /** The version before the last update, for "Go back". */
  previous?: string;
  /** Set once after an update installed, until the app acknowledges it. */
  justUpdated?: { from: string; to: string };
  /** Set when an update didn't start and YO Grader went back to `to`. */
  rolledBack?: { from: string; to: string; at: string };
}

/** Body of `PUT /api/update/settings`. */
export interface UpdateSettings {
  autoInstallFixes: boolean;
}

/**
 * Response of `GET /api/update`, `POST /api/update/check`, `/install`, `/rollback`, `/acknowledge` and
 * `PUT /api/update/settings`. `restarting`: the server stops in a moment and the launcher starts the new version.
 */
export type UpdateResponse = { success: true; status: UpdateStatus; restarting?: boolean } | ApiErrorResponse;

// ---------------------------------------------------------------------------------------------------------------
// 0.6.0: Rounds 5 and later (T12, T13, T14, T16, T17, T21, T22 of docs/plan/IMPROVEMENTS.md). All additive.
// ---------------------------------------------------------------------------------------------------------------

/** T12: what the provider said about a saved API key. */
export type ApiKeyResult = 'ok' | 'invalid' | 'no_balance' | 'unreachable';

/** T12: one provider's API key, as the Setup page shows it. Never holds the key or a part of it. */
export interface ApiKeyCheck {
  provider: GraderProvider;
  /** Whether a key is set. */
  set: boolean;
  /** The result of testing the key. Missing when it wasn't tested or none is set. */
  result?: ApiKeyResult;
  /** The account's balance, when the provider reports one. */
  balance?: { amount: number; currency: string };
  /**
   * True when the key also comes from the computer's own environment variables. Those win over `.env` at the next
   * start, so a key saved in the app wouldn't last.
   */
  fromEnvironment?: boolean;
}

/**
 * T12: body of `PUT /api/settings/api-keys`, accepted only from the app's own page. An empty string removes the key;
 * a missing field leaves it as it is.
 */
export interface ApiKeysRequest {
  deepseek?: string;
}

/**
 * T12: response of `PUT /api/settings/api-keys` (nothing tested, so no `result`) and `POST /api/health/check-keys`
 * (each set key tested).
 */
export type ApiKeysResponse = { success: true; keys: ApiKeyCheck[] } | ApiErrorResponse;

/**
 * T13: a corrected score. Filled by the server from `PUT /api/revisions/:id/correction`. The app and the panel show
 * it, and skills, progress and the practice queue count it, instead of `totalScore`.
 */
export interface GradeCorrection {
  /** The right score, from 0 to the grade's `maxScore`. */
  totalScore: number;
  /** Why, in the student's words. */
  note?: string;
  /** ISO 8601. */
  correctedAt: string;
}

/** T13: body of `PUT /api/revisions/:id/correction`. `DELETE` on the same path removes the correction. */
export interface CorrectionRequest {
  totalScore: number;
  note?: string;
}

/** T13: response of both correction routes: the grade as saved, or 400 / 404 with `ApiErrorResponse`. */
export type CorrectionResponse = { success: true; revision: RevisionGradingResult } | ApiErrorResponse;

/** T16: token use of one grading call. Filled by the server; read by the app and the panel. */
export interface GraderUsage {
  /** All input tokens, the cached ones included. */
  inputTokens: number;
  cachedInputTokens?: number;
  /** All output tokens, the reasoning ones included. */
  outputTokens: number;
  reasoningTokens?: number;
  /** An estimate from the server's price table. Missing when the model's price isn't known. */
  costUsd?: number;
}

/**
 * T17: response of `POST /api/revisions/:id/regrade`: 202 with a job to poll at `/api/grade-answer/status/:jobId`,
 * or `ApiErrorResponse` (404 unknown grade; 400 no saved answer, or it had images, which aren't stored).
 */
export type RegradeResponse = { success: true; jobId: string } | ApiErrorResponse;

/**
 * T21: event names of `GET /api/events` (server-sent events). `revisions-changed`: the saved grades changed through a
 * save, correction, delete, import or sync, so the app loads them again. Events carry no grade data.
 */
export const SERVER_EVENTS = ['revisions-changed'] as const;

/** T21: one value of `SERVER_EVENTS`. */
export type ServerEvent = (typeof SERVER_EVENTS)[number];

/**
 * T28: one task of an exam that was opened on Valkolakki. Saved by the server in `data/task-index.json`; read by the
 * app, so the daily sheet can suggest a task that hasn't been done yet. Never holds the task's text.
 */
export interface TaskIndexEntry {
  /** The same `examKey` and `taskId` (the extension's `questionId`) a grade of this task gets. */
  examKey: string;
  examTitle?: string;
  subject: Subject;
  /** Math only. */
  mathLevel?: 'pitka' | 'lyhyt';
  taskId: string;
  maxScore?: number;
  /** The skill the task mainly tests, as DeepSeek labelled it. Empty when no single skill fits: never suggest it. */
  skills: string[];
  /** When the exam was first opened (ISO 8601). */
  seenAt: string;
}

/** T28: one task in `TaskIndexRequest`. */
export interface TaskIndexTask {
  taskId: string;
  maxScore?: number;
  /** The task as the student sees it, sent to DeepSeek to label the skill and then dropped. */
  text: string;
}

/**
 * T28: body of `POST /api/task-index`: every task of one opened exam that can be graded. Filled by the extension, once
 * per opened exam.
 */
export interface TaskIndexRequest {
  examKey: string;
  examTitle?: string;
  subject: Subject;
  mathLevel?: 'pitka' | 'lyhyt';
  tasks: TaskIndexTask[];
}

/**
 * T28: response of `POST /api/task-index`. `known`: every task is in the index already, so nothing is sent to DeepSeek.
 * `labelling`: DeepSeek labels the new ones in the background. If that fails nothing is saved, and the exam is labelled
 * the next time it is sent. No DeepSeek key is an `ApiErrorResponse`.
 */
export type TaskIndexSendResponse = { success: true; state: 'known' | 'labelling' } | ApiErrorResponse;

/** T28: response of `GET /api/task-index`. */
export type TaskIndexResponse = { success: true; entries: TaskIndexEntry[] } | ApiErrorResponse;
