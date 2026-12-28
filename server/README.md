# server: the YO Grader API

An Express server that grades one typed answer at a time and stores the grades. It listens on `127.0.0.1:3000` only.

## Routes

| Route                                                | What                                                                                     |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `GET /api/health`                                    | `HealthResponse`: `{ status: 'ok', version, providers: { deepseek, gemini }, timestamp }` (`gemini` is always false) |
| `PUT /api/settings/api-keys`                         | Body: `{ deepseek? }` (an empty string removes the key). Saves the key in `.env` and uses it at once; replies `ApiKeysResponse`, never with the key. App only (T12) |
| `POST /api/health/check-keys`                        | Tests the saved key with DeepSeek's balance endpoint: `ok`, `invalid`, `no_balance` or `unreachable`, and the balance. App only (T12) |
| `POST /api/grade-answer`                             | Validates the answer, starts a grading job, replies `202 { jobId }`                      |
| `GET /api/grade-answer/status/:jobId`                | `processing`, `completed` (with the revision as saved) or `failed` (with an error)       |
| `GET /api/revisions`                                 | All saved grades, newest first, with skill tags and error types normalized               |
| `GET /api/revisions/by-task?examKey=&questionId=`    | The newest grade for that task (`{ success, revision }`), `404` when none, `400` without both |
| `PUT /api/revisions/:id/correction` | Body: `{ totalScore, note? }`, the student's own score (T13). `400` outside 0 to the maximum or for a grade of several tasks. `DELETE` removes it. Both answer with the saved grade |
| `POST /api/revisions/:id/regrade` | Grades the saved answer again (T17): `202 { jobId }`, polled like a new grade. `400` when the answer wasn't saved whole (no submission, or screenshots) |
| `GET /api/events` | Server-sent events (T21): `revisions-changed` after every change to the saved grades, without their data |
| `DELETE /api/revisions/:id`                          | Deletes one grade                                                                        |
| `GET /api/export`                                    | Every grade as an `ExportFile` download (`yo-grader-backup-<date>.json`)                 |
| `POST /api/import`                                   | Body: an `ExportFile`. Merges by id; replies `{ success, added, replaced, kept }`        |
| `GET /api/sync`, `POST /api/sync/enable` / `now` / `disable` | Sync between computers (`SyncResponse`); `enable` takes `{ folder }`, 400 when it is missing |
| `POST /api/task-index`                               | Body: `TaskIndexRequest`, the tasks of an opened exam. `200` when all are in the index, else `202` while DeepSeek labels the new ones in the background; `503` without a key (T28) |
| `GET /api/task-index`                                | `{ success, entries }`: every task of the opened exams with its skill (T28)              |
| `POST /api/bug-report`                               | Body: `BugReportRequest`. Appends the note and the grade's debug info to `data/bug-reports.txt`; replies `{ success, reportText, file }` |
| `GET /api/update`, `POST /api/update/check`          | Self-update status (`UpdateResponse`); `check` asks GitHub now (T11)                      |
| `POST /api/update/install` / `rollback`              | Restarts into the downloaded version, or back to the previous one. `409` while a grade is running, `400` when there is nothing to install or go back to |
| `PUT /api/update/settings`, `POST /api/update/acknowledge` | `{ autoInstallFixes }`; `acknowledge` hides the "updated" / "rolled back" notice     |

`providers` in the health reply says which API keys are set, never their values; `version` is the `package.json`
version (in the portable build, the release version from `app/install.json`). T11 adds `installKind` (`portable` or
`source`) and, in the portable build, `extensionVersion`: the version in the folder's `extension/manifest.json`, which
the extension compares with its own to reload itself. An import adds new ids and replaces a saved grade only when the imported one is newer (`createdAt`); a file
that fails validation (wrong version, a grade without an id, date, scores, confidence or tasks, duplicate ids, or a
text field, `submission`, `grader` or criteria list of the wrong type) is a `400` that names the grade, and nothing is
imported.

A problem report (`routes/bugReport.ts`) needs a note (at most 5000 characters) and a `source` (`app` or `panel`); the
text comes from `formatDebugInfo` in `@domain/debugInfo`, and reports are appended one at a time, newest last. Each
grade also keeps `submission.pageMaxScore`, the max points the page sent, so a report shows whether the page or the
model set the maximum.

Errors on `/api/*` are always JSON (`{ success: false, error }`). A request body over the 20 MB JSON limit gets a
`413` that says the answer's images are too large. `POST /api/import` has its own 100 MB limit
(`IMPORT_BODY_LIMIT`), since a backup grows with every grade; over it, the `413` says the backup file is too large. Grading jobs live in memory for 2 hours.

## Security

- **Host check (every route).** Only requests whose `Host` header is `localhost:3000` or `127.0.0.1:3000` are served;
  anything else gets a `403`. This stops a DNS-rebinding page from reading your grades.
- **Origin check (`/api/*`).** Requests with an `Origin` header are accepted only from `http://localhost:3000`,
  `http://127.0.0.1:3000` and the browser extension. Requests without an `Origin` (page loads, curl) are allowed.
- **API keys (`PUT /api/settings/api-keys`, `POST /api/health/check-keys`).** Accepted only with the app's own `Origin`
  (`appOriginOnly`): the extension and requests without an `Origin` get a `403`. The key is never in a reply, an error
  or the log, and a request that can't be parsed isn't quoted. `envFile.ts` changes only the key's line in `.env`.
  A `DEEPSEEK_API_KEY` in the computer's own environment wins over `.env` at the next start, so the reply says so
  (`fromEnvironment`).
- **`EXTENSION_ID` (optional, in `.env`).** When empty, the only extension origin accepted is YO Grader's own,
  `chrome-extension://oogelnpgkehpmjjmddlbbibeknfimnoh` (`PINNED_EXTENSION_ID`, the ID the manifest `key` gives it on
  every computer), so another installed extension can't read the grades or grade on your API key (L11). A developer
  who re-keys the extension sets its ID here, or `*` to accept any extension. Restart the server after changing it.
  The startup log says which applies (`describeExtensionAccess`).

## Task index (T28)

The extension posts the tasks of each exam that is opened. `taskIndex/labelTasks.ts` asks DeepSeek Flash for one skill per
task, in one request without the reasoning step (`ModelRequest.quick`), and only for tasks not in the index yet. The result
is in `data/task-index.json`: no task text, `skills: []` when no single skill fits or the model names an unknown one. A
failed request saves nothing, and the exam is labelled the next time it is posted. The file isn't in sync or backups; when
it is unreadable it starts over, since opening an exam rebuilds it.

## Grading

`gradingService.gradeTypedAnswer` builds the prompts (`prompts/loader.ts`), then tries the models in order: DeepSeek
V4 Pro and then Flash for text, Flash alone when there are images. Without `DEEPSEEK_API_KEY` nothing is graded. Gemini
was removed after 0.5 (T25): a `GEMINI_API_KEY` left in `.env` is ignored, and the startup log and the error say so.

- **Deadline.** The whole cascade, retries included, has `GRADING_DEADLINE_MS` (3.5 minutes). Every provider call
  gets an `AbortSignal` for the time left; when it runs out the job fails with "Grading took too long". It stays
  under the extension's 4-minute polling timeout, so a grade never appears after the extension gave up.
- **Retries.** A call is retried on HTTP status 429, 503, 500, 502 and 504 (`err.status`, never the message text),
  waiting for the provider's `Retry-After` when it sends one, else an exponential backoff.
  A wait that would pass the deadline is skipped and the next model runs. A dropped connection, also in the middle of a
  reply, is tried once more after a second (L14).
- **The same answer twice (L15).** While an answer is being graded, an identical request (answer, screenshots, HVP and
  settings) gets the running job's id instead of a second paid job.
- **Cost (T16).** `providers/deepseekPrices.ts` has DeepSeek's price list with its date; `DEEPSEEK_PRICES` in `.env` adds or
  replaces a price. A grade by a model without a price has its tokens but no `costUsd`.
- **Models (L16).** `DEEPSEEK_MODELS` and `DEEPSEEK_IMAGE_MODELS` in `.env` (comma lists) replace the built-in models for
  text and for screenshots. The last text model also labels the task index. The startup log names them.
- **Truncation.** A reply cut off by the output-token limit (`finish_reason: 'length'`) throws `TruncatedOutputError`, and the next model is tried; a partial grade is never
  saved.
- **Validation.** `toGradingResult` coerces numbers, clamps each criterion's `pointsEarned` to
  `0..pointsAllocated`, and when the criteria don't add up to the score uses their sum (clamped to `maxScore`),
  lowers the confidence to at most Medium and adds a note to `confidenceNotes`. The same confidence limit and a note
  apply when the criteria's allocated points don't add up to `maxScore`, or a subtask's to its own maximum (L10); the
  points are not rescaled.
- **Missing text (L9).** When the model leaves out what is correct or why points were lost, the grade says so in the
  feedback language.
- **Subtasks.** A grade holds one task, but the model may return a task's subtasks (5.1, 5.2) as separate entries of
  `tasks`. Every entry counts: their scores are added up (the criteria check runs per subtask), their criteria are
  listed together with the subtask in front (`5.1: …`), their texts are joined under `**5.1:**` headings, and the max
  points, when the page sent none, are the subtasks' sum.
- **Error types (T4).** `errorClassification` is one of `ERROR_CLASSES` (`toErrorClass` from
  `@domain/errorClasses`): case, spaces and hyphens are forgiven, anything else becomes `other`. It follows the saved
  score, which the criteria sum may have changed: `None` at full points, and never `None` when points were lost (a
  missing type or the model's `None` is then `other`). Old grades are normalized the same way when read.
- **What was graded (T1).** Each new grade keeps `submission`: the answer, task text, HVP, HVP version and the
  number of pasted images. Image data is never stored.
- **Which model (T3).** Each new grade has `grader: { provider, model, durationMs }` from the model that succeeded;
  `durationMs` is that one successful call, without earlier failed tries or retry waits.

| File                                      | What                                                                    |
| ----------------------------------------- | ----------------------------------------------------------------------- |
| `gradingService.ts`                       | `gradeTypedAnswer` (cascade + deadline); re-exports the grading pieces |
| `grading/attempts.ts`                     | The model list from the API keys; `describeGradingSetup`                |
| `grading/retry.ts`                        | `callWithRetry`, `parseRetryAfter`                                      |
| `grading/modelJson.ts`                    | `robustJsonParse`: code fences, surrounding text, truncated JSON        |
| `grading/toGradingResult.ts`              | Model JSON → `RevisionGradingResult`, with the checks above             |
| `grading/errors.ts`                       | Error classes and `formatFriendlyErrorMessage`                          |
| `providers/deepseek.ts` | The provider call |

## Storage

`storage.ts` keeps all grades in `data/revisions.json` (relative to the working directory). The server creates
`data/` and an empty file at startup. A regrade of the same Valkolakki task replaces the earlier grade, and the
earlier grade's `{ createdAt, totalScore, maxScore }`, together with its own `attempts`, goes into the new grade's
`attempts` (T2), oldest first, at most 20 (`MAX_ATTEMPTS`). Skills still counts only the latest grade.
`importRevisions` merges a backup by id in one write.

- A file that isn't valid JSON (for example a merge-conflict marker) is never read as "no grades" and never written
  over: `GET /api/revisions` answers `500` with a message that names the file and says whether a backup exists.
- Each save writes a temp file and renames it into place, after copying the previous good file to
  `data/revisions.json.bak`. Saves and deletes run one at a time.

## Sync between computers (0.3.0)

`sync/service.ts` syncs grades through a folder that a drive app copies between computers (Google Drive for desktop;
`sync/detect.ts` finds `G:\Oma Drive` / `My Drive`). The settings and this computer's deletions are in
`data/sync.json`. Inside the chosen folder, in `YO Grader\`, each computer writes only its own
`<hostname>_<id>.yograder-sync.json` (a `SyncFile`: all its grades and the ids it deleted).

- **Pull:** at start, every 60 s when another computer's file changed, and on `POST /api/sync/now`. The other files
  are merged into `data/revisions.json` in one `store.update` step by `sync/merge.ts`: deletions from any computer
  win (with the older grades of a deleted grade's task), the newer `createdAt` wins for the same id, and the same
  Valkolakki task keeps only its newest grade with the others in `attempts`. A local grade is never dropped for any
  other reason, and merging the same files again changes nothing.
- **Push:** 2 s after a save, delete or import (`withSync` in `app.ts` wraps the store), after a pull that changed
  something, and on Ctrl + C. The file is written to a temp name and renamed.
- A grade in another computer's file that fails the import check (`revisionCheck.ts`) is skipped and named in the
  status's `warnings` (L12); the file's other grades are merged.
- A file that doesn't parse (still downloading) is skipped with a warning; a missing folder (Drive not running) is an
  error on the status, never a crash.

## Self-update of the portable build (T11, 0.4.0)

Only a copy whose `app/install.json` says `"kind": "portable"` updates itself; a git checkout reports `source` and
never downloads or writes anything (`git pull` updates it). `UPDATE_CHECK=off` in `.env` turns checking off.

- **Check** (`update/service.ts`): 30 s after start, every 6 h and on `POST /api/update/check`, it reads
  `https://github.com/<repo>/releases/latest/download/latest.json` (`LatestReleaseManifest`; `repo` from
  `install.json`). No token and no API rate limit. A failed check only sets `error` on the status.
- **Download** (`update/download.ts`): redirects are followed by hand and only to `github.com` and
  `*.githubusercontent.com` over HTTPS; the size and SHA-256 must match `latest.json`. It takes the update zip (app and
  extension only, ~2 MB), or the full zip when `latest.json` names another Node.js than `install.json`.
- **Stage** (`update/unpack.ts`): the zip is unpacked into `<install>/update/staged/` (fflate). An entry with `..`, an
  absolute path or a drive letter rejects the whole zip; an entry outside the allowlist in `update/layout.ts` is
  skipped, so `app/.env`, `app/data/` and the `.bat` are never written. `staged.json` is written last.
- **Fix or feature** (`updateKind` from `@domain/version`): a new patch is staged with `appliesOnStart` when
  **Install fixes automatically** is on (the default, `update/settings.json`), so it installs at the next start. A new
  minor or major version waits for **Update now** (`POST /api/update/install`).
- **Install** (`update/apply.ts`, run by the launcher while the server is stopped): each unit (`app/server.cjs`,
  `app/dist/`, `app/prompts/`, … and `app/install.json` last) is moved to `update/previous/` and the staged one into
  place; `extension/` is synced file by file, since Chrome has that folder loaded. Renames retry on
  `EBUSY`/`EPERM`/`EACCES` (antivirus, OneDrive). A failure partway undoes the steps already done.
- **Launcher** (`update/launcher.ts` → `app/launcher.cjs`, what `Start YO Grader.bat` runs): takes
  `update/launcher.lock`, installs a staged update that `appliesOnStart`, and starts `server.cjs` as a child with an
  IPC channel. Exit code 75 means "restart" (Update now, Restart now, Go back); 98 means the port is in use. If the
  new version exits with an error before it says `ready`, or within 20 s after, the launcher restores
  `update/previous/`, marks that version bad (it is skipped until a newer one comes out) and starts again; the app
  then shows `rolledBack`.

State lives in `<install>/update/` (`state.json`, `settings.json`, `staged/`, `previous/`), next to `app/`, never in
`app/data/`. `YO_UPDATE_TEST_RELEASES` (a local URL) and `YO_GRADER_PORT` are for `update/launcher.test.ts` only.

## Layout

`index.ts` loads `.env`, creates the app (`app.ts`: security checks, `routes/*.ts`, JSON errors) and adds Vite (dev)
or `dist/` (production). `routes/parseTypedAnswerBody.ts` validates the grading request,
`routes/parseExportFile.ts` the import file (each grade with `revisionCheck.ts`, which sync uses too);
`routes/backup.ts` has export and import. `version.ts` reads the version from `package.json` (bundled in by esbuild).

## Running

- `npm run dev`: `tsx server/index.ts`, with the app served through Vite middleware.
- `npm run build && npm start`: bundles the server to `dist/server.cjs` with esbuild and serves the built app.
- Keys come from `.env` (see `.env.example`): `DEEPSEEK_API_KEY`, and optionally `EXTENSION_ID`
  and `UPDATE_CHECK`.
