# Lane `server`: the Express API and grading cascade

Read the root `CLAUDE.md` first (lanes, rules, PR format).

**Owns:** everything under `server/`.

**Key files**

- `index.ts`: loads `.env`, creates the app, adds Vite middleware in dev and `dist/` in production, listens on
  127.0.0.1:3000.
- `app.ts`: `createApp(options)`: Host and Origin checks (`security.ts`), the JSON limit and its 413, the routes in
  `routes/*.ts`, JSON errors. Tests pass a temp store and a stub grader.
- `gradingService.ts`: `gradeTypedAnswer`: the model cascade (DeepSeek, then Gemini) under one deadline
  (`GRADING_DEADLINE_MS`, below the extension's 4-minute poll). The pieces are in `grading/`: `retry.ts`
  (status-based, Retry-After), `modelJson.ts` (`robustJsonParse`), `toGradingResult.ts` (coercion, clamping, sum
  check), `attempts.ts`, `errors.ts` (`TruncatedOutputError`, `DeadlineExceededError`, friendly messages).
- `providers/deepseek.ts`, `providers/gemini.ts`: the provider calls. They take an `AbortSignal`, throw
  `TruncatedOutputError` on an output-limit stop, and put `status` / `retryAfterMs` on HTTP errors.
- `storage.ts`: `createRevisionStore(file)`; the default store is `data/revisions.json` (gitignored). Throws on an
  unparseable file, writes atomically with a `.bak`, serializes writes.

**Conventions**

- Never log API keys or put them in responses or error messages.
- Keep every route and API response shape unless the contract changed (`shared/contract/`, between rounds only).
- Prompt text comes from `prompts/loader.ts` (`getTypedAnswerSystemPrompt`, `buildTypedAnswerUserPrompt`); skill
  matching from `@domain/skills`. Use them, don't copy them.
- No new dependencies inside a round (`Needs:` in the PR).
- Tests: `server/**/*.test.ts`, run by `npm test`. Don't call real AI APIs in tests (stub `fetch` or pass
  `attempts`), and never read `data/`: use a temp file with `createRevisionStore`, or fixtures such as
  `shared/domain/__fixtures__/`.

**Must not touch:** `prompts/`, `shared/`, `app/`, `extension/` (the extension's timeout in
`extension/src/content.ts` is read-only for you), root files.
