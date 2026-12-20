# Lane `extension`: the Valkolakki browser extension

Read the root `CLAUDE.md` first (lanes, rules, PR format).

**Owns:** everything under `extension/`, except the `version` in `manifest.json` (infra bumps it between rounds).

**Key files**

- `src/extract.ts`: reads the task, answer and HVP from Valkolakki's page. Every page selector lives in `SELECTORS`.
  `equationLatex` reads an equation image's LaTeX from `data-latex`, else `alt`, else `src`'s `latex=` (Valkolakki
  often leaves `data-latex` empty). An unreadable one becomes `[kaava]`, never an empty `$$`, and is counted in
  `ExtractedTask.unreadableEquations`; `content.ts` then refuses to grade.
- `src/content.ts`: the grade button and panel lifecycle, sending the answer, polling (`POLL_TIMEOUT_MS`), Cancel
  (an `AbortController` per panel) and the live language switch (`chrome.storage.onChanged` → `panel.setLanguage`).
- `src/panel.ts`: the result panel. Text it shows is `Localized` (one string per language) so it can re-render in
  the other language; sections are `<details>` (criteria open). `richText` renders `parseRichText` blocks with DOM
  APIs (never `innerHTML` for text; only KaTeX's MathML output is set as HTML). The footer has the model (T3) and
  the `<serverUrl>/#/answers/<id>` link (T8); `setServerUrl` follows an Options change.
- `src/restore.ts`: T5, restoring a grade from `GET /api/revisions/by-task` when the session cache has none, and
  the stale check against the grade's `submission`.
- `src/images.ts` / `src/imagePlan.ts`: screenshot shrinking before sending; keep the decisions in the pure
  `imagePlan.ts` (node-tested).
- `src/background.ts`: forwards API calls (`ALLOWED_API_PATH` in `src/messages.ts`; keep it exact, with any query
  string spelled out, as for `revisions/by-task`). T11: after each API reply and at worker start it runs
  `src/selfUpdate.ts`, which calls `chrome.runtime.reload()` when `/api/health`'s `extensionVersion` (the portable
  folder's `manifest.json`) is newer than the running version, no grade ran in the last 60 s, and it hasn't already
  reloaded for that version. `content.ts` turns "Extension context invalidated" (a page opened before the reload)
  into "YO Grader was updated: reload this page"; Options warns when Chrome loads the extension from another folder.
- `options.html`, `src/options.ts`: server address and language; the page's own labels follow the language (fi/en).
  "Test connection" shows `HealthResponse`'s version and providers.
- `manifest.json` `key`: the public key that pins the extension ID (L6). The ID is in `README.md` and checked by
  `test/restore.test.ts`; the private key is never committed.
- `icons/`: `icon.svg` and the PNGs the manifest lists; `scripts/render-icons.mjs` re-renders the PNGs.
- `build.mjs`: esbuild bundle into `extension/dist/` (also copies `icons/`). `test/`: Playwright tests on saved pages
  (`content.test.ts` runs the real content script with a fake `chrome`) and node tests.

**Conventions**

- The extension only reads Valkolakki: never call Valkolakki's API, never change the page's answers.
- Every page selector lives in `SELECTORS` in `src/extract.ts`. When Valkolakki changes its markup, fix the selector
  and refresh the fixture (see `README.md`).
- Run `npm run test:extension` (and `npm run build:extension`) before every commit.
- Shared logic comes from `@domain/...`, types from `@contract/types`; esbuild bundles them in.
- No new dependencies inside a round (`Needs:` in the PR).
- The `/api/grade-answer` request body is the frozen contract; `content.test.ts` checks its keys.
- Functions passed to `page.evaluate` in tests are compiled by tsx with `keepNames`; use the test's `newPage()`,
  which shims the `__name` helper in the page.

**Must not touch:** `server/`, `prompts/`, `shared/`, `app/`, root files, and the `version` field in `manifest.json`.
