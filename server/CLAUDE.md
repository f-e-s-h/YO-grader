# Lane `server`: the Express API and grading cascade

Read the root `CLAUDE.md` first (lanes, rules, PR format).

**Owns:** everything under `server/`.

**Key files**

- `index.ts`: loads `.env`, creates the app, adds Vite middleware in dev and `dist/` in production, listens on
  127.0.0.1:3000.
- `app.ts`: `createApp(options)`: Host and Origin checks (`security.ts`), the JSON limit and its 413, the routes in
  `routes/*.ts`, JSON errors. Tests pass a temp store and a stub grader.
- `gradingService.ts`: `gradeTypedAnswer`: the model cascade (DeepSeek V4 Pro, then Flash) under one
  deadline (`GRADING_DEADLINE_MS`, below the extension's 4-minute poll). The pieces are in `grading/`: `retry.ts`
  (status-based, Retry-After), `modelJson.ts` (`robustJsonParse`), `toGradingResult.ts` (coercion, clamping, sum
  check, subtasks merged into one task, skills through `resolveTaskSkills`), `attempts.ts`, `errors.ts` (`TruncatedOutputError`, `DeadlineExceededError`, friendly messages).
- `providers/deepseek.ts`: the provider call. It takes an `AbortSignal`, throws
  `TruncatedOutputError` on an output-limit stop, and puts `status` / `retryAfterMs` on HTTP errors.
- `shutdown.ts` (L17): SIGINT, SIGTERM and SIGHUP write a pending sync change, at most 4 s, then exit 0.
- `envFile.ts` (T12): changes one value in `.env` and keeps every other byte. `routes/apiKeys.ts` saves and tests the key,
  `providers/deepseekBalance.ts` asks DeepSeek for the balance. Only the app's own page may call them (`appOriginOnly`).
- `storage.ts`: `createRevisionStore(file)`; the app's file is `REVISIONS_FILE`, `data/revisions.json` (gitignored).
  Throws on an unparseable file, writes atomically with a `.bak`, serializes writes. A Valkolakki regrade carries the replaced
  grade into `attempts` (T2, at most 20); `importRevisions` merges a backup by id (T9). Reads normalize skills and
  `errorClassification` (T4, `toErrorClass` from `@domain/errorClasses`). A skill tag that can't be mapped is kept as
  it is, so storage doesn't use `resolveTaskSkills`, which drops it (L19).
- Corrections (T13): `setCorrection` in `storage.ts` always moves `updatedAt` past the last change, and `changedAt` decides which
  copy of a grade is newer, in sync and in an import. A replaced grade's attempt keeps its corrected score, its cost (T16) and
  whether the answer changed (T22, `carryAttempts`).
- `routes/events.ts` (T21): `GET /api/events`. The store's `onChanged` fires after every write, a sync merge included, so a
  new way to change grades needs nothing more as long as it goes through the store.
- `providers/deepseekPrices.ts` (T16): the price list, copied from DeepSeek's page with its date. Never guess a price.
- `taskIndex/` (T28): `labelTasks.ts` (one DeepSeek request per exam, `quick`), `store.ts` (`data/task-index.json`, never
  a task's text). `routes/taskIndex.ts` checks the request and labels each exam once at a time. Tests pass their own `label`.
- `revisionCheck.ts`: `revisionProblem`, the check every grade from outside passes: an import (T9) and the other
  computers' sync files (L12).
- `sync/`: sync between computers through a Google Drive folder (0.3.0). `service.ts` (pull, push, timer,
  `data/sync.json`), `merge.ts` (the pure merge rules), `detect.ts` (finding the Drive folder,
  asynchronously and cached for a minute, L17). `neededDeletions` in `merge.ts` forgets a deletion after 90 days, once no other
  computer's file could bring the grade back. `app.ts`'s `withSync`
  tells the service about every local change. Routes in `routes/sync.ts`.
- `update/`: self-update of the portable build (T11, 0.4.0). `service.ts` (checks `latest.json`, downloads, stages;
  does nothing in a source install), `download.ts` (GitHub hosts only, size cap, SHA-256), `unpack.ts` (zip-slip guard
  and the target allowlist in `layout.ts`: never `app/.env` or `app/data/`), `apply.ts` (installs a staged update
  with undo, and rolls back), `launcher.ts` (bundled as `app/launcher.cjs`: applies, starts `server.cjs` as a child,
  restarts on exit 75, rolls back a crash on the first start). `testkit.ts` builds fake installs and releases for the
  tests; `launcher.test.ts` runs real bundles end to end. Routes in `routes/update.ts`.
- `routes/`: `health.ts` (T10, `HealthResponse`; T11 adds `installKind` and `extensionVersion`), `revisions.ts`
  (list, by-task T5, delete), `backup.ts` (T9 export/import, validated by `parseExportFile.ts`), `gradeAnswer.ts`
  (jobs), `update.ts` (T11). Type response bodies with the contract types.

**Conventions**

- Never log API keys or put them in responses or error messages.
- Keep every route and API response shape unless the contract changed (`shared/contract/`, between rounds only).
- Prompt text comes from `prompts/loader.ts` (`getTypedAnswerSystemPrompt`, `buildTypedAnswerUserPrompt`); skill
  matching from `@domain/skills`. Use them, don't copy them.
- No new dependencies inside a round (`Needs:` in the PR).
- The updater must keep working for the copies already installed: a release that breaks `server/update/` (or the
  `latest.json` and zip layout it reads) leaves them unable to update. The running launcher is the previous
  version's until the user restarts the `.bat`, so keep exit code 75 (restart), 98 (port in use) and the IPC
  `{ type: 'ready' }` message.
- Tests: `server/**/*.test.ts`, run by `npm test`. Don't call real AI APIs in tests (stub `fetch` or pass
  `attempts`), and never read `data/`: use a temp file with `createRevisionStore`, or fixtures such as
  `shared/domain/__fixtures__/`.

**Must not touch:** `prompts/`, `shared/`, `app/`, `extension/` (the extension's timeout in
`extension/src/content.ts` is read-only for you), root files.
