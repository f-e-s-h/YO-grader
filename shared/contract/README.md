# shared/contract: types shared by the app, the server and the extension

`types.ts` defines the shape of a saved grade (`RevisionGradingResult`) as it is stored in `data/revisions.json`,
returned by `GET /api/revisions` and `GET /api/grade-answer/status/:jobId`, and shown by the app and the extension
panel. Import it as `@contract/types`.

| Type                    | What                                                                            |
| ----------------------- | ------------------------------------------------------------------------------- |
| `RevisionGradingResult` | One graded answer: score, confidence, tasks, Valkolakki exam metadata            |
| `GradedRevisionTask`    | One task in a grade: score, skills, HVP checklist, feedback fields              |
| `RevisionCriterionItem` | One HVP criterion: points allocated and earned, status, feedback                |
| `TaskSkill`             | A skill tag and how the task did on it (strong / adequate / weak)               |
| `SkillStat`, `SkillEvidenceItem` | Skill statistics as computed by `@domain/skillStats`                   |
| `Subject`, `TaskStatus`, `ConfidenceLevel` | Small enums                                                  |
| `RevisionSubmission`, `RevisionAttempt`, `GraderInfo` | What was graded (T1), earlier attempts (T2), which model graded (T3) |
| `ERROR_CLASSES`, `ErrorClass` | The one list of error types for `errorClassification` (T4)                |
| `ApiErrorResponse`      | `{ success: false, error }`, the body of every failed API call                  |
| `RevisionByTaskQuery`, `RevisionByTaskResponse` | `GET /api/revisions/by-task` (T5)                       |
| `ProgressPoint`, `SkillTrend`, `SubjectProgress`, `TrendDirection` | Progress over time (T7)              |
| `ExportFile`, `ImportResponse` | Backup file and `POST /api/import` result (T9)                           |
| `HealthResponse`        | `GET /api/health`: version and which API keys are set (T10); `installKind` and `extensionVersion` (T11) |
| `LatestReleaseManifest`, `ReleaseFile` | `latest.json`, attached to every GitHub release (T11)            |
| `UpdateStatus`, `UpdateResponse`, `UpdateSettings`, `AvailableRelease`, `InstallKind`, `UpdateKind` | `/api/update*`: self-update of the portable build (T11) |
| `ApiKeysRequest`, `ApiKeysResponse`, `ApiKeyCheck`, `ApiKeyResult` | API keys from the app: save and test (T12) |
| `GradeCorrection`, `CorrectionRequest`, `CorrectionResponse` | A score corrected by the student (T13)     |
| `GraderUsage`           | Tokens and estimated cost of a grade (T16)                                      |
| `RegradeResponse`       | `POST /api/revisions/:id/regrade` (T17)                                         |
| `SERVER_EVENTS`, `ServerEvent` | `GET /api/events` (T21)                                                  |
| `TaskIndexEntry`, `TaskIndexRequest`, `TaskIndexTask`, `TaskIndexSendResponse`, `TaskIndexResponse` | `/api/task-index`: tasks of opened exams with their skill (T28) |

Changes are additive and happen only between rounds; see `CLAUDE.md`. What changed when is in `CHANGELOG.md`.
