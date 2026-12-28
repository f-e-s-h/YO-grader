# Contract changelog

Every change is additive: old grades in `data/revisions.json` still load. Item IDs are from
`docs/plan/IMPROVEMENTS.md` Part D.

## 0.9.0 (what a grade cost, T16)

- `RevisionAttempt.costUsd?`: what a replaced grade cost, so a month's total still counts it after a regrade. The
  server's storage fills it; `@domain` reads it.

## 0.8.0 (task index, T28)

New types only; saved grades don't change.

- `TaskIndexEntry` (`{ examKey, examTitle?, subject, mathLevel?, taskId, maxScore?, skills, seenAt }`): one task of an
  exam opened on Valkolakki. The server fills it from DeepSeek's labels and saves it; the app and `@domain` read it.
- `TaskIndexRequest` with `TaskIndexTask` (`{ taskId, maxScore?, text }`) and `TaskIndexSendResponse` for
  `POST /api/task-index`. The extension fills the request. `text` is only for the labelling and is never saved.
- `TaskIndexResponse` for `GET /api/task-index`.

## 0.6.0 (Rounds 5 and later)

On saved grades, all optional:

- **T13** `RevisionGradingResult.correction?: GradeCorrection` (`{ totalScore, note?, correctedAt }`) and `updatedAt?`.
  The server fills both; the app, the panel and `@domain` read the corrected score, and sync compares `updatedAt`.
- **T16** `GraderInfo.usage?: GraderUsage` (`{ inputTokens, cachedInputTokens?, outputTokens, reasoningTokens?,
  costUsd? }`). The server fills it; the app and the panel show the cost.
- **T17** `RevisionSubmission.mathLevel?` and `language?`. The server fills them and reads them back for a regrade.
- **T22** `RevisionAttempt.answerChanged?`. The server's storage fills it; the app reads it.

Computed, not saved:

- **T14** `SkillEvidenceItem.revisionId?`, `taskId?` and `examTitle?`. `@domain` fills them; the app reads them.

New types for routes:

- **T12** `ApiKeysRequest` (`{ deepseek? }`), `ApiKeyResult`, `ApiKeyCheck` (`{ provider, set, result?, balance?,
  fromEnvironment? }`) and `ApiKeysResponse` for `PUT /api/settings/api-keys` and `POST /api/health/check-keys`. Never a
  key value.
- **T13** `CorrectionRequest` and `CorrectionResponse` for `PUT` and `DELETE /api/revisions/:id/correction`.
- **T17** `RegradeResponse` for `POST /api/revisions/:id/regrade`.
- **T21** `SERVER_EVENTS` (`'revisions-changed'`) and `ServerEvent` for `GET /api/events`.

`'Gemini'` stays in `GraderProvider` and `providers.gemini` in `HealthResponse` after Gemini is removed (T25), because old
grades and old apps read them.

## 0.4.0 (self-update of the portable build, T11)

- `InstallKind` (`'portable' | 'source'`) and `UpdateKind` (`'fix' | 'feature'`).
- `LatestReleaseManifest` (`format: 1`, `version`, `publishedAt`, `notes?`, `node`, `update`, `full`) with
  `ReleaseFile` (`file`, `size`, `sha256`): the `latest.json` attached to every release.
- `UpdateStatus` (`current`, `installKind`, `state`, `latest?`, `staged?`, `lastCheckedAt?`, `error?`,
  `autoInstallFixes`, `checkEnabled`, `releasesUrl?`, `previous?`, `justUpdated?`, `rolledBack?`) with `AvailableRelease`;
  `UpdateSettings` (`autoInstallFixes`) and `UpdateResponse` (`{ success: true, status, restarting? }` or
  `ApiErrorResponse`) for `GET /api/update`, `POST /api/update/check`, `/install`, `/rollback`, `/acknowledge` and
  `PUT /api/update/settings`.
- `HealthResponse.installKind?` and `HealthResponse.extensionVersion?` (the extension version on disk).

## 0.3.0 (sync between computers)

- `SyncFile` (`format: 1`, `deviceId`, `deviceName`, `appVersion?`, `updatedAt`, `revisions`, `deleted`), the file
  each computer writes into the shared sync folder, and `SyncDeletion` (`id`, `deletedAt`).
- `SyncStatus` (`enabled`, `folder?`, `deviceName`, `lastSyncAt?`, `lastResult?`, `error?`, `warnings?`, `devices`,
  `candidates`) with `SyncDevice`, `SyncChangeCounts` and `SyncFolderCandidate`; `SyncEnableRequest` (`folder`) and
  `SyncResponse` (`{ success: true, status }` or `ApiErrorResponse`) for `GET /api/sync` and
  `POST /api/sync/enable`, `/now`, `/disable`.

## 0.2.1 (Report a problem)

- `RevisionSubmission.pageMaxScore?: number`: the max points the extension read from the page title; missing when
  the page had none.
- `BugReportSource` (`'app' | 'panel'`), `BugReportContext` (`pageUrl?`, `extensionVersion?`, `error?`,
  `uiLanguage?`), `BugReportRequest` (`note`, `source`, `revisionId?`, `context?`) and `BugReportResponse`
  (`{ success: true, reportText, file }` or `ApiErrorResponse`) for `POST /api/bug-report`.

## 0.2.0 (between Round 1 and Round 2)

On `RevisionGradingResult`, all optional:

- **T1** `submission?: RevisionSubmission`: `{ answerText, questionText, hvpText, hvpVersion?, imageCount }`. The
  server fills it; images are never stored, only counted.
- **T2** `attempts?: RevisionAttempt[]`: `{ createdAt, totalScore, maxScore }` of earlier grades of the same task,
  oldest first. Skills still counts only the latest grade.
- **T3** `grader?: GraderInfo`: `{ provider: GraderProvider ('DeepSeek' | 'Gemini'), model, durationMs }`.

New constants and types:

- **T4** `ERROR_CLASSES` (readonly const array) and `ErrorClass`: `None`, `calculation_error`, `conceptual_error`,
  `notation_error`, `missing_justification`, `incomplete`, `precision_error`, `units_error`, `reasoning_error`,
  `other`. `GradedRevisionTask.errorClassification` stays `string` for old grades; new grades hold an `ErrorClass`,
  and anything unknown becomes `other`.
- **T5** `RevisionByTaskQuery` and `RevisionByTaskResponse` for
  `GET /api/revisions/by-task?examKey=&questionId=`: `{ success: true, revision }`, or 404/400 `ApiErrorResponse`.
- `ApiErrorResponse`: `{ success: false, error }`, the shape every API error already has.
- **T7** `ProgressPoint` (`date`, `percentage`, `rollingAverage`, `revisionId?`), `TrendDirection`, `SkillTrend`
  (`skill`, `subject`, `points`, `direction`, `change`) and `SubjectProgress` (`subject`, `points`).
- **T9** `ExportFile`: `{ version: 1, exportedAt, appVersion?, revisions }`, and `ImportResponse`:
  `{ success: true, added, replaced, kept }` or `ApiErrorResponse`.
- **T10** `HealthResponse`: `{ status: 'ok', version, providers: { deepseek, gemini }, timestamp? }`. Booleans
  only, never key values.

Who builds what in Round 2: server (T1–T5, T9, T10), prompts (T4), domain (T7), app and extension (the UI halves).
