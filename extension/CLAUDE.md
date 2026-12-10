# Lane `extension`: the Valkolakki browser extension

Read the root `CLAUDE.md` first (lanes, rules, PR format).

**Owns:** everything under `extension/`, except the `version` in `manifest.json` (infra bumps it between rounds).

**Key files**

- `src/extract.ts`: reads the task, answer and HVP from Valkolakki's page. Every page selector lives in `SELECTORS`.
- `src/content.ts`: the grade button and panel lifecycle, sending the answer, polling (`POLL_TIMEOUT_MS`).
- `src/panel.ts`: the result panel. `src/background.ts`: forwards API calls (`ALLOWED_API_PATH` in `src/messages.ts`).
- `options.html`, `src/options.ts`: server address and feedback language.
- `build.mjs`: esbuild bundle into `extension/dist/`. `test/`: Playwright tests on saved pages.

**Conventions**

- The extension only reads Valkolakki: never call Valkolakki's API, never change the page's answers.
- Every page selector lives in `SELECTORS` in `src/extract.ts`. When Valkolakki changes its markup, fix the selector
  and refresh the fixture (see `README.md`).
- Run `npm run test:extension` (and `npm run build:extension`) before every commit.
- Shared logic comes from `@domain/...`, types from `@contract/types`; esbuild bundles them in.
- No new dependencies inside a round (`Needs:` in the PR).

**Must not touch:** `server/`, `prompts/`, `shared/`, `app/`, root files, and the `version` field in `manifest.json`.
