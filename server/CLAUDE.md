# Lane `server`: the Express API and grading cascade

Read the root `CLAUDE.md` first (lanes, rules, PR format).

**Owns:** everything under `server/`.

**Key files**

- `index.ts`: the Express app on 127.0.0.1:3000: origin check, routes, in-memory grading jobs, Vite middleware in
  dev and `dist/` in production.
- `gradingService.ts`: one answer → the model cascade (DeepSeek, then Gemini), retries, JSON repair, and
  `toGradingResult` (model JSON → `RevisionGradingResult`).
- `deepseekService.ts`, `geminiService.ts`: the provider calls.
- `storage.ts`: `data/revisions.json` (created on first start; gitignored).

**Conventions**

- Never log API keys or put them in responses or error messages.
- Keep every route and API response shape unless the contract changed (`shared/contract/`, between rounds only).
- Prompt text comes from `prompts/loader.ts` (`getTypedAnswerSystemPrompt`, `buildTypedAnswerUserPrompt`); skill
  matching from `@domain/skills`. Use them, don't copy them.
- No new dependencies inside a round (`Needs:` in the PR).
- Tests: `server/**/*.test.ts`, run by `npm test`. Don't call real AI APIs in tests, and never read `data/`: use fixtures such as `shared/domain/__fixtures__/`.

**Must not touch:** `prompts/`, `shared/`, `app/`, `extension/` (the extension's timeout in
`extension/src/content.ts` is read-only for you), root files.
