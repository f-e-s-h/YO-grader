# YO Grader: improvement plan and lane layout

This plan lists every improvement found in a full read of the repository, with logic kept apart from UI/UX, and the
folder layout ("lanes") that lets 3–5 agents work in parallel without merge conflicts. The agent prompts for each
round are in [`agent-prompts.md`](agent-prompts.md).

- Line references (`file:line`) in Parts A–D are to commit `ef6ca31`, before Round 0 moves the files. Part E (Round
  3) is a second full read, and its references are to commit `3930578` (version 0.4.0).
- Item IDs (L1, PT2, S3, U1, E2, X1, T4…) are stable. Agents, PRs and commits refer to them.
- Priority: **P1** fix first, **P2** worthwhile, **P3** nice to have.
- **[verified]** means the bug was reproduced by running the code, not only read.
- Baseline at `ef6ca31`: `npm run lint` passes and the 5 extension tests pass.

## How to use this plan

1. Merge the branch that adds `docs/plan/` into `main`, so every agent can read it.
2. **Round 0:** run one agent with the Round 0 prompt. Review and merge its PR. Before you pull it on your own
   computer, copy `data/revisions.json` somewhere safe (see A5).
3. **Round 1:** run the 5 lane agents in parallel, one per lane. Merge their PRs in any order. Every PR must pass
   CI, including the lane check.
4. **Between rounds:** run one agent with the contract prompt and merge it.
5. **Round 2:** run the 5 lane agents again.
6. **Before Round 3:** run one agent with the "Before Round 3: contract" prompt (shapes for T12–T17) and merge it.
7. **Round 3:** run the 5 lane agents (Part E). When their PRs are merged, run one app agent for the halves that need
   Round 3's domain exports, then infra for the README.

---

## Part A: Lane layout and conflict rules

### Why the current layout conflicts

- `src/` is the React app, yet `server/` and `extension/` import from it (`server/storage.ts:3-4`,
  `server/gradingService.ts:2-3`, `server/gradingPrompts.ts:7-8`, `extension/src/panel.ts:6-9`,
  `extension/src/content.ts:18`). A change to a shared helper therefore touches the app folder.
- A few files are edited by almost every feature: `server.ts` (all routes), `server/gradingPrompts.ts` (all three
  subjects, 803 lines), `src/utils/skillMapping.ts` (all subjects, 668 lines), `src/types.ts`, `README.md`, and
  `package.json` with its lockfile.
- `data/revisions.json` is tracked in git. Any agent that runs the app and grades something changes it, so two such
  branches always conflict.
- There is no formatter, so diffs pick up whitespace-only changes. `bun.lock` is committed but there is no
  `package-lock.json`, even though the README tells you to use npm.

### Target layout

```
app/                React UI (was src/; index.html moves in)          lane: app
server/             Express API, jobs, storage, grading cascade       lane: server
prompts/            grading prompt text (one .md per subject/level)   lane: prompts
                    + loader.ts + eval/
extension/          browser extension, including its build script     lane: extension
shared/domain/      pure logic used by app, server and extension:     lane: domain
                    skills/<subject>.ts, skill stats, exam grouping,
                    LaTeX/rich-text parsing, formatPoints
shared/contract/    types and API request/response shapes             lane: contract (frozen during a round)
tools/, .github/, docs/, root files (package.json, lockfile,          lane: infra (between rounds only)
tsconfig.json, vite.config.ts, CLAUDE.md, README.md, .gitignore …),
and the version in extension/manifest.json
data/               runtime data, gitignored
```

Each lane folder has its own `CLAUDE.md` (what it owns, its key files and conventions) and `README.md` (developer
docs). Tests sit next to the code as `**/*.test.ts`.

The TypeScript config stays a single root `tsconfig.json`, owned by infra. Per-lane tsconfigs were considered but
dropped: tsc type-checks imported shared files with the importing project's settings, so a lane switching on
`strict` would break on other lanes' code. Turning on `strict` is a later, repo-wide infra task.

### Rules that make merges conflict-free

1. **Disjoint lanes.** A branch edits only its lane's paths. Reading anything is fine. `tools/lanes.json` maps each
   lane to its paths. `npm run lane:check -- <lane>` compares the branch with `origin/main` (committed and
   uncommitted changes) and fails on any path outside the lane. Agents run it before every commit. CI runs it on
   every PR, taking the lane from the `[lane]` prefix of the PR title.
2. **One agent per lane per round.**
3. **No registries shared across lanes.** Tests are found by glob, so adding a test never edits `package.json`.
   Each subject has its own prompt files and skill file.
4. **Contract freeze.** `shared/contract/` and the root files change only between rounds, in one small PR that
   merges before the round starts. Contract changes are additive: new optional fields, never renames or removals.
   During a round, the domain lane adds new exports instead of changing the signature of an existing one.
5. **Dependencies only between rounds.** A lane that needs a package writes `Needs: <package> (why)` in its PR
   description, and infra adds it before the next round. Lane agents never edit `package.json` or the lockfile.
6. **Formatting once.** Prettier, `.editorconfig`, and `.gitattributes` (`* text=auto eol=lf`) are applied in
   Round 0. CI runs `format:check`, so no branch carries whitespace-only changes.
7. **Docs per lane.** A lane edits only its own `README.md` and `CLAUDE.md`. The root README is the user tutorial
   and only infra edits it. A lane lists its user-facing changes under `README changes:` in its PR description, and
   infra folds them in between rounds.
8. **Version bumps** (`extension/manifest.json` version, `package.json` version) happen only in infra. This makes
   `extension/manifest.json` the one file shared by two lanes (extension and infra). Infra never runs at the same
   time as the lane agents, so the overlap can't cause a conflict.

**Can it be 100% conflict-proof?** For git conflicts, yes. Git only conflicts when two branches change the same
file, so if every branch passes the lane check and the lanes that run at the same time don't overlap, no merge order
can conflict. What lanes cannot prevent is a *semantic* conflict: two PRs merge cleanly but break each other at
runtime, for example the app reading a field that the server stopped filling. The contract freeze makes that rare,
and CI on `main` after each merge catches what remains. Round 0 moves almost every file, so it must merge before any
lane branch starts.

**With only 3 agents,** use the `backend` lane (server + prompts + domain) next to app and extension.

### Round 0 (one agent, alone, behavior-preserving)

- **A1 Tooling.** Run `npm install`, commit `package-lock.json`, and delete `bun.lock`. Add `prettier` and
  `playwright` as devDependencies. Move `vite`, `@vitejs/plugin-react` and `@tailwindcss/vite` to devDependencies.
  Add `.prettierrc`, `.prettierignore`, `.editorconfig` and `.gitattributes`. Format the repo in a commit of its own.
- **A2 Snapshot first.** Before moving anything, add tests that record today's behavior:
  - `getTypedAnswerSystemPrompt` for every subject × math level × language;
  - `buildTypedAnswerUserPrompt` for a sample input;
  - a table of about 40 phrases → `canonicalizeSkill` / `inferSkillFromText` results, including today's wrong
    ones.

  After the move, the same snapshots must still pass unchanged.
- **A3 Moves (with `git mv`).**
  - `src/` → `app/`, with `index.html` moving into `app/` as well (Vite `root: 'app'`, build output still in
    `dist/`).
  - `src/types.ts` → `shared/contract/`.
  - The skill constants, skill mapping, skill stats, the grade helpers and the LaTeX segment parser →
    `shared/domain/`, with skills split into one file per subject. `scoreToneClass`, a Tailwind class helper, stays
    in `app/`.
  - `server.ts` → `server/index.ts`.
  - `server/gradingPrompts.ts` → `prompts/*.md` plus `prompts/loader.ts`. The prompt text is read at runtime from
    the repo root, the same way `server/storage.ts` finds `data/`.
  - `scripts/build-extension.mjs` → `extension/build.mjs`.
- **A4 Aliases.** Add `@contract/*` and `@domain/*` paths in `tsconfig.json` (tsx and esbuild read them) and a
  matching `resolve.alias` in Vite.
- **A5 Data.** Run `git rm --cached data/revisions.json` and gitignore `data/`. Copy the sample grade to a test
  fixture under `shared/domain/`.

  ⚠️ When a commit removes a tracked file, pulling it deletes your local copy. Copy your own `data/revisions.json`
  somewhere safe before you pull Round 0. If you forget, the file is still in git history:
  `git show ef6ca31:data/revisions.json`.
- **A6 Cleanup.**
  - Remove `public/assets/aistudio/`.
  - Fix the stale `index.html` description, which mentions a hint ladder and a recommender and lists only Long
    Math and Physics.
  - Drop `experimentalDecorators` and `useDefineForClassFields` from tsconfig.
  - Fix the `clean` script, which deletes a `server.js` that no longer exists.
  - Update the README's project-structure section.
- **A7 Scripts.** Add `test` (unit tests by glob, without the Playwright suite), `test:extension`, `format`,
  `format:check`, `lint`, `lane:check` and `verify` (all of them in order).
- **A8 CI.** Add `.github/workflows/ci.yml`. It runs `verify` on every push and PR (installing Chromium for
  Playwright) and the lane check on PRs.
- **A9 Agent docs.** Add a root `CLAUDE.md` with these rules, the lane table and the commands, plus a `CLAUDE.md`
  and `README.md` in each lane.

---

## Part B: Logic improvements (no UI change needed)

### Server lane

- **L1 P1 Data loss on a corrupt file.** `getRevisions` swallows JSON errors and returns `[]`
  (`server/storage.ts:50-54`). The next `saveRevision` then overwrites the whole file with `[newGrade]`. A
  merge-conflict marker in `revisions.json` is enough to trigger it.
  - Fix: throw on a parse error, write atomically (temp file, then rename), keep a `.bak` of the previous file, and
    serialize writes through a promise queue.
- **L2 P1 Truncated output saved as a real grade.** Neither provider checks why the model stopped: DeepSeek's
  `finish_reason` (`server/deepseekService.ts:67-75`) and Gemini's `finishReason` (`server/geminiService.ts:54-59`)
  are ignored. `robustJsonParse` then repairs the cut-off JSON (`server/gradingService.ts:144-147`) and a partial
  grade is saved. Gemini is the likely trigger: `maxOutputTokens: 8192` with HIGH thinking.
  - Fix: treat a `length` / `MAX_TOKENS` stop as a failure and move to the next model.
- **L3 P1 Validate the grade.** The prompt says the criteria points must add up to the score, but nothing checks it
  (`toGradingResult`, `server/gradingService.ts:238-288`).
  - Fix: coerce the numbers and clamp each criterion to its allocated points. If the score differs from the
    criteria sum, use the sum, set confidence to at most Medium, and add a note.
- **L4 P1 Timeout mismatch.** The extension gives up after 4 minutes (`extension/src/content.ts:23`), but one
  DeepSeek call may run for 5 minutes (`server/deepseekService.ts:6`), before any retries or the three Gemini
  fallbacks. You see "took too long", yet the grade shows up in the app later.
  - Fix: give the whole cascade one deadline of about 3.5 minutes and pass an `AbortSignal` to every provider call.
- **L5 P2 Friendly "too large" error.** Eight images of up to 5 MB each (`extension/src/content.ts:24-25`) come to
  about 53 MB as base64, but the server's JSON limit is 20 MB (`server.ts:35`). The extension then shows a bare
  "request entity too large".
  - Fix: return a clear message. The root-cause fix is E3.
- **L6 P2 Local security hardening.**
  - Add a Host-header allowlist (`localhost:3000`, `127.0.0.1:3000`). A DNS-rebinding page can read
    `GET /api/revisions` today, because same-origin GET requests carry no Origin header (`server.ts:28-32`).
  - Accept only this extension's ID instead of any `chrome-extension://` origin, so another installed extension
    can't grade on your key. The ID is pinned with a manifest `key` (extension lane, Round 2) and read from config.
  - The unescaped LaTeX fallback in the app is item U6.
- **L7 P3 Retry by status code, not by searching strings.** `includes('503')` matches any message that happens to
  contain those digits (`server/gradingService.ts:28-31, 66-74`).
  - Fix: use `err.status`, and honor `Retry-After`.
- **L8 P3 Internal split, with tests.** Move routes to `server/routes/*.ts`. Split the grading cascade into
  modules (retry, model-JSON parsing, attempt list, providers). Add unit tests for `parseTypedAnswerBody`,
  `robustJsonParse` and `toGradingResult`.

### Prompts lane

- **PT1 P1 Short math gets the long-math exam structure.** `subjectRules('math')` always returns
  `LONG_MATH_RULES` (`server/gradingPrompts.ts:679-683`). That text says "Long Mathematics ALWAYS follows this
  exact structure … 13 tasks … 12 points" (lines 64-81), which contradicts the short-math role line.
  - Fix: common math principles plus one structure block per level. Defer to the maximum score from the page and
    to the HVP.
- **PT2 P1 Instructions that don't apply.** The physics rules ask for a text score format like "Score: 13 / 15"
  (lines 298-300) and tell the model to "use code execution" (line 563). The output is JSON and the model has no
  tools. The hard-coded "ALWAYS 15 / 20 points" claims will be wrong once the exam format changes.
  - Fix: remove them, or soften them and defer to the maximum score.
- **PT3 P2 Grading regression set.** Add `prompts/eval/`: answers with their HVP and a trusted score, and a script
  that grades them and reports the mean absolute error per subject. Run it before merging any prompt change.
  - Keep real answers gitignored (`prompts/eval/cases.local/`) and commit only 2–3 anonymized example cases.

### Domain lane

- **S1 P1 [verified] Finnish stems never match inflected words.** `inferSkillFromText` wraps stems in `\b…\b`
  (`src/utils/skillMapping.ts:636-666`), and JavaScript's `\b` doesn't count ä/ö as word characters. Results today:

  | Input | Returns |
  |---|---|
  | "Derivaatta ja ääriarvo" | algebra |
  | "integraalin laskeminen" | algebra |
  | "trigonometriset yhtälöt" | algebra |
  | "ympyräliikkeen keskihakukiihtyvyys" | mechanics |

  - Fix: match by prefix with `(?:^|[\s_])` boundaries, as the chemistry patterns already do
    (`src/utils/skillMapping.ts:520-537`).
- **S2 P1 [verified] Physics tasks get math skills, which then vanish.** For physics, `canonicalizeSkill` returns
  `induction` for "electromagnetic induction", `calculus` for "differential equations" and `algebra` for "algebraic
  manipulation". The Skills page only lists the subject's own skills (`src/utils/skillStats.ts:48-50`), so these
  tags silently count for nothing.
  - Fix: accept only skills in the subject's own list. When nothing maps, fall back to inference.
- **S3 P2 Three different rules for "weak".** The Priority Focus card counts skills with ≥2 tasks below 65 %
  (`src/components/SkillsView.tsx:35`). The Needs Work filter uses ≥1 task (line 32). A row's status uses ≥3
  (`src/utils/skillStats.ts:61`). So a skill can count as a priority while its own row says "insufficient
  evidence".
  - Fix: one rule with named, exported thresholds, applied through `statusType`. The app switches to it in U4.
- **S4 P2 Better skill math.**
  - Each task tags its skills as strong / adequate / weak, but the stats give every tagged skill the task's overall
    percentage. Use the per-skill tag.
  - Weight recent tasks more, so improvement shows.
  - For U4: an evidence item's `notes` should say where points were lost when the task lost points, instead of
    what was correct (`src/utils/skillStats.ts:35`).

  Both changes stay inside `computeSkillStatistics`, so the contract doesn't change.
- **S5 P2 `parseRichText()` as a new export.** Model output contains `**bold**` and numbered lists (see the sample
  grade), which today show up as raw asterisks. Add markdown handling (bold, italics, ordered and unordered lists)
  together with the LaTeX segments. Leave `parseLatexSegments` unchanged; the app and extension switch over in
  Round 2 (T6).
- **S6 P2 Tests.** A golden table of phrases → skills (the S1/S2 cases fail before the fix). Tests for
  `computeSkillStatistics`, `groupByExam`, `formatPoints`, `parseLatexSegments` and `parseRichText`.

### Extension lane

- **E1 P2 Language change without a reload.** A language change in Options only applies after a page reload. Listen
  to `chrome.storage.onChanged` and call the existing but unused `panel.setLanguage`.
- **E2 P2 Cancel.** Add a Cancel button while grading. It stops polling and re-enables the grade button.
- **E3 P2 Smaller screenshots.** Downscale and recompress them in the content script before sending (about 1600 px
  on the long side, WebP or JPEG, under about 1.5 MB each). This fixes L5 at its source and cuts token cost.

---

## Part C: UI/UX improvements (no logic or contract change needed)

### App lane

- **U1 P1 URL routing.** Add hash routes `#/answers`, `#/answers/<id>` and `#/skills`. Today a refresh or the
  browser's Back button loses the open grade (`src/App.tsx:8`, `src/components/AnswersView.tsx:38`). Routes also
  make T8's deep link possible.
- **U2 P1 Tell "error" apart from "empty".** A failed load is only logged (`src/App.tsx:17-18`), so with the server
  stopped you see "No graded answers yet".
  - Show an error banner with a Retry button.
  - Show a loading skeleton; today loading renders nothing.
- **U3 P2 Answers list.**
  - Filter by subject and by "low confidence only", and add text search.
  - Make the delete button visible on touch screens; today it only appears on hover
    (`src/components/AnswersView.tsx:130`).
  - Replace `window.confirm` with an Undo toast.
- **U4 P2 Skills page.**
  - Hide skills without data behind "Show N skills without data".
  - Drop the raw key shown under each skill name (`src/components/SkillsView.tsx:259-261`).
  - Replace jargon captions like "≥70% with high/med obs" with plain language.
  - Add `aria-expanded` to the expandable rows.
  - Take every count and filter from `row.statusType` (S3).
  - In a skill's task list, show the points lost, not only what was correct. The data side of this is in S4.
- **U5 P3 Finnish UI.** Add `app/i18n/{fi,en}.ts`. Today the UI is English while the feedback is Finnish by
  default, so pages mix the two. Default to Finnish, like the extension.
- **U6 P3 Small fixes.**
  - The header is `max-w-6xl` but the page body is `max-w-5xl` (`src/components/Navigation.tsx:17` vs
    `src/App.tsx:51`); align them.
  - Escape the text in the KaTeX error fallback, which goes into `innerHTML` (`src/components/LatexText.tsx:24`).
  - Optional dark mode.

### Extension lane

- **X1 P2 Collapsible panel.** Make the panel's sections collapsible, with the criteria open and the rest closed.
  Long feedback currently pushes the page far down under the HVP.
- **X3 P3 Icons and English Options.** Add extension icons; the manifest has none, so Chrome shows a puzzle piece.
  Add an English version of the Options page, which is Finnish only.

---

## Part D: Tandem items (contract change first, then both sides)

The between-rounds contract PR adds the shapes in the "Contract" column. Then in Round 2 each lane builds its half in
parallel.

| ID | What | Contract (between rounds) | Server / prompts / domain (Round 2) | App / extension (Round 2) |
|---|---|---|---|---|
| T1 P1 | **Keep what was graded.** The README says Valkolakki deletes practice answers, yet YO Grader doesn't save the answer itself | `submission?: { answerText, questionText, hvpText, hvpVersion?, imageCount }` on the revision | Fill it in `toGradingResult` | GradeDetail: "Your answer", task text and HVP in collapsible sections |
| T2 P2 | **Attempt history.** A regrade currently replaces the old grade (`server/storage.ts:71-83`) | `attempts?: { createdAt, totalScore, maxScore }[]` (earlier attempts, oldest first) | Storage keeps them on regrade; Skills still counts only the latest | "Attempt 3: 4 → 7 → 9 p" with a sparkline |
| T3 P2 | **Which model graded** | `grader?: { provider, model, durationMs }` | Fill it in | Badge in GradeDetail; footer line in the panel |
| T4 P2 | **One error-type list.** The prompt's list ≠ the server's default `reasoning_error` (`server/gradingService.ts:279`), and the UI shows snake_case | `ERROR_CLASSES` const and `ErrorClass` type | Prompts list it; the parser maps unknown values to `other` | Human labels (fi/en) |
| T5 P2 | **Restore a grade after a browser restart.** Today it lives only in the extension's session cache | `GET /api/revisions/by-task?examKey&questionId` → `{ success, revision }` or 404 | Route | Extension falls back to it; `ALLOWED_API_PATH` updated |
| T6 P2 | **Rich text** (needs S5 merged) | none | — | App `LatexText` and extension `richText` use `parseRichText` |
| T7 P2 | **Progress over time** | `SkillTrend` / `ProgressPoint` types | Domain: trend and time-series functions | App: per-subject trend chart (SVG, no new dependency) and per-skill trend arrows |
| T8 P2 | **"Open in YO Grader ↗"** link (needs U1 merged) | none (`revision.id` already exists) | — | Panel link to `http://localhost:3000/#/answers/<id>` |
| T9 P3 | **Export / import backup** | Export file shape `{ version, exportedAt, revisions }` | `GET /api/export`, `POST /api/import` (merge by id, validate) | Export and Import buttons on Answers |
| T10 P3 | **Easy setup for friends** | Health payload `{ status, providers: { deepseek, gemini }, version }` (never key values) | Health route returns it; infra adds `npm run setup` (copy `.env`, check Node, build the extension) | App "Setup check" page; Options page shows the same |
| T11 P2 | **Self-update of the portable build** (0.4.0). Updating meant extracting a new 40 MB zip and copying `app\.env` and `app\data` by hand | `InstallKind`, `UpdateKind`, `LatestReleaseManifest` (`latest.json`), `UpdateStatus`, `UpdateSettings`, `UpdateResponse`; `HealthResponse.installKind?` and `extensionVersion?`. Domain: `version.ts` (`updateKind`: patch = fix, minor = feature) | `server/update/`: checks `releases/latest/download/latest.json`, downloads and checks SHA-256, unpacks with an allowlist (never `.env` or `data/`), stages; `launcher.cjs` applies it at start, restarts on exit 75 and rolls back a version that crashes on its first start. Routes `/api/update*`. Infra: `release` job in `ci.yml` (`tools/next-version.mjs`) publishes every shipped merge to main as the next patch | `UpdateBanner` (feature: **Päivitä nyt**; fix: installs at next start; updated; rolled back) and the Updates card on Setup. The extension reloads itself when the folder has a newer version |

The two later ideas from the first read are now scheduled in Part E: the "careful mode" that grades twice became
T17 (a second opinion), and the projected exam grade became T20.

---

## Part E: Round 3 (second read at `3930578`)

Rounds 0–2 and T11 are merged. This part lists what a second full read of every lane found at commit `3930578`
(0.4.0), and line references here are to that commit. IDs continue the existing series (L9 follows L8). As before,
logic is kept apart from UI/UX; an idea that needs both is a tandem item in E.3.

### E.1 Logic improvements (no UI change needed)

#### Server lane

- **L9 P2 Finnish grades get English filler.** When the model leaves a text field out, `toGradingResult` writes
  "Steps and calculations verified against HVP.", "None. All criteria fulfilled." or "Deductions per YTL marking
  guide." whatever the feedback language (`server/grading/toGradingResult.ts:213-215`). The score-mismatch note
  next to it already comes in Finnish and English.
  - Fix: language-aware defaults, or an empty field that the UI hides. Test: a `fi` reply without `whatIsCorrect`.
- **L10 P2 A checklist that doesn't fit the task.** L3 checks that the earned points add up to the score, but not
  that the allocated points add up to the task's maximum, so a 14-point checklist for a 12-point task passes.
  - Fix: when the allocated sum differs from `maxScore` (per part, when the part has one), confidence at most
    Medium and a fi/en note. Don't rescale the points.
- **L11 P2 Accept only YO Grader's extension by default.** The manifest `key` fixes the extension ID
  `oogelnpgkehpmjjmddlbbibeknfimnoh` (`extension/README.md:36-40`), yet with `EXTENSION_ID` empty, as it ships, the
  server accepts any `chrome-extension://` origin (`server/security.ts:32`). Any other installed extension can
  read every grade and grade on the student's key.
  - Fix: default to the pinned ID; `EXTENSION_ID="*"` accepts any extension (for a developer who re-keys it). Infra
    updates `.env.example` and the README after the round.
- **L12 P2 Check other computers' grades before merging them.** `mergeRevisions` keeps any remote entry that has an
  id (`server/sync/merge.ts:47`). A half-synced or hand-edited sync file can put a grade without tasks, dates or
  numeric scores into `revisions.json`, and the app then shows it broken.
  - Fix: run remote grades through the import check (`revisionProblem` in `routes/parseExportFile.ts`, moved to a
    module both use), skip the bad ones and name them in `SyncStatus.warnings`.
- **L13 P2 Gemini: schema-checked JSON and room to think.** Gemini gets `maxOutputTokens: 8192` with HIGH thinking
  (`server/providers/gemini.ts:96`), DeepSeek 32768 for the same job. Since L2 a cut-off reply is a paid call thrown
  away. Gemini can also enforce a JSON schema, which would make most `robustJsonParse` repairs unnecessary.
  - Fix: check the `[Gemini usage]` log lines and raise the limit to match DeepSeek's. Add
    `server/grading/responseSchema.ts` (the shape `toGradingResult` reads) and pass it as Gemini's response schema;
    a test checks that every key in `prompts/output-schema.md` is in it.
- **L14 P3 Retry a dropped connection once.** A network error (connection reset, DNS) has no HTTP status, so
  `callWithRetry` throws at once (`server/grading/retry.ts:42`) and the cascade jumps to the next model. Retry once
  after about a second.
- **L15 P3 One job per identical answer.** Two tabs, or a second click while a grade runs, start two jobs for the
  same answer (`server/routes/gradeAnswer.ts:49-55`): two paid calls, and the second save turns the first into an
  "attempt" (`server/storage.ts:183`).
  - Fix: key running jobs by subject, exam, task and a hash of the answer, HVP and image sizes; a duplicate gets the
    running job's id.
- **L16 P3 Model names from `.env`.** `DEEPSEEK_MODELS` and `GEMINI_MODELS` (comma lists) override the built-in
  lists (`server/providers/deepseek.ts:13`, `server/providers/gemini.ts:7`), so a retired model can be swapped
  without waiting for a release.
- **L17 P3 Sync and shutdown housekeeping.**
  - Deletions are kept forever (`server/sync/service.ts:357`). Drop one once every computer's sync file is newer
    than it.
  - `GET /api/sync` checks about 50 drive paths synchronously on every call (`detect()`, `server/sync/service.ts:288`);
    an offline mapped drive can stall the server. Cache the result for a minute and check asynchronously.
  - Only Ctrl+C writes a pending sync change before exit (`server/index.ts:75`). Do the same on SIGTERM (the
    launcher forwards it) and SIGHUP (closing the window).

#### Prompts lane

- **PT4 P2 Explain the extension's markers.** The answer text contains `[kuva N]` where screenshot N was pasted,
  `[2.1]` labels when one HVP covers several answer fields, and `(tyhjä)` for an empty field
  (`extension/src/extract.ts:215, 348-349`). The prompt only says that images come "after the text"
  (`prompts/common-input.md:6`).
  - Fix: say what each marker means and that image N is the N-th attachment. Update the snapshots on purpose.
- **PT5 P2 Criteria first, score last.** The output schema asks for `score` before `criteriaChecklist`
  (`prompts/output-schema.md:12-15`), so the model names a number and then itemizes it, and L3 overrides the number
  when the two disagree.
  - Fix: order the schema checklist → score (their sum) → texts → skills and error type. Measure with
    `npm run eval`, including how often the score-correction note appears before and after.
- **PT6 P2 Chemistry rules at the level of math and physics.** `subjects/chemistry.md` has 66 lines against 221 for
  math and 343 for physics: no exam-structure block, no follow-through section of its own, nothing on graph or
  spreadsheet screenshots.
  - Fix: add them from YTL's published chemistry assessment material, naming the source. Add chemistry eval cases
    first, so the change can be measured.
- **PT7 P2 An eval that shows bias and consistency.** `prompts/eval/run.ts` prints only the mean absolute error,
  over two made-up cases.
  - Add the signed bias per subject; `--repeat N` with each case's spread (does the same answer get the same
    score?); `--out` and `--baseline` to save a run and compare two; `--from-backup <export.json>` to turn
    corrected grades (T13) into cases. Real cases stay in `cases.local/`.

#### Domain lane

- **S7 P1 [verified] Bare LaTeX commands are cut in half.** `parseLatexSegments` wraps unwrapped macros with an
  alternation in which short names come first and nothing checks the next character
  (`shared/domain/latexSegments.ts:27-28`). Results at `3930578`:

  | Input | Becomes |
  |---|---|
  | `\int_0^1 x dx` | `$\in$` + "t_0^1 x dx" |
  | `x \leq 3` | `$\le$` + "q 3" |
  | `\infty` | `$\in$` + "fty" |
  | `\left( x \right)` | `$\le$` + "ft( x \right)" |
  | `a \cdots b` | `$\cdot$` + "s b" |

  All model feedback in the app and the panel goes through it (via `parseRichText`) whenever the model forgets the
  dollar signs.
  - Fix: a macro name must not be followed by a letter (`(?![A-Za-z])`); add `int`, `sum`, `lim`, `leq`, `geq`,
    `neq`, `left`/`right`, `cdots`, `Delta`. Tests with the five cases above.
- **S8 P2 Where the points go.** Every grade has an error type (T4), but only the grade page shows it. New export
  `pointsLostByErrorClass(grades, subject | 'all', since?)`: per error type, the tasks and the points lost, counting
  the latest grade of each task. The app card is T19.
- **S9 P2 Redo queue.** New export `redoQueue(grades, now)`: tasks whose latest grade lost at least a third of the
  points, each due 1, 3, 7 or 21 days after its latest attempt (the more attempts, the longer the wait), with the
  exam link (`valkolakkiExamUrl`). Pure: the caller passes `now`. The app page is T18.
- **S10 P2 Labels in the UI language.** `SKILL_LABELS` are fixed "English (Finnish)" strings such as "Calculus
  (Differentiaali- ja integraalilaskenta)", shown as they are in the Finnish UI (`app/components/SkillsView.tsx:308`,
  `app/components/GradeDetail.tsx:405`). `subjectLabel` and `gradeTitle` are English only, and nothing imports them
  (`shared/domain/grades.ts:3, 21`).
  - Fix: new export `skillLabel(key, 'fi' | 'en')` from one table per language; mark the two unused helpers
    deprecated.
- **S11 P3 Skills not practised lately.** The skill average weights tasks against the skill's own newest task
  (`shared/domain/skillStats.ts:72`), so a skill last practised five months ago looks as current as yesterday's.
  New export `skillFreshness(stat, now)`: days since the last task and a `stale` flag (over 45 days).

#### Extension lane

- **E4 P2 Say which screenshots were left out.** `loadImages` silently drops a screenshot that fails to load or
  can't be shrunk, and every one after the eighth (`extension/src/images.ts:85, 93`). The model then reads
  "[kuva 3]" with no image 3, and a restored grade always shows as changed, because the saved image count is the
  number that arrived (`extension/src/restore.ts:30`).
  - Fix: return what was skipped; the panel says so before the result ("1 kuva jäi pois") and the stale check
    compares against what was sent.

### E.2 UI/UX improvements (no logic or contract change needed)

#### App lane

- **U7 P2 Skills page counts follow the subject filter.** The "Arvioidut vastaukset" card and "Laskettu N
  vastauksesta" count every grade even when one subject is chosen (`app/components/SkillsView.tsx:153, 186`).
- **U8 P3 Moving around.**
  - Previous and next task of the same exam on the grade page, also with ← and →.
  - Keep the Answers filters in the URL (`#/answers?subject=physics&q=…`), so Back and refresh keep them;
    `parseHash` reads only the path (`app/router.ts:12`).
- **U9 P3 Dark mode.** Follows `prefers-color-scheme`, with a toggle next to FI / EN. (U6 listed it as optional; it
  wasn't done.)

#### Extension lane

- **X4 P2 The right "start YO Grader" hint.** The panel and Options tell everyone to run `npm run dev`
  (`extension/src/content.ts:31, 46`, `extension/src/options.ts:26, 46`), but friends start the portable
  `Start YO Grader.bat`. Remember `installKind` from the last `/api/health` in `chrome.storage.local` and show the
  matching step, or both while it is unknown.
- **X5 P3 Attempts and error type in the panel.** The app shows "Yritys 3: 4 → 7 → 9 p" and the error type; the
  panel shows neither (`renderResult`, `extension/src/panel.ts:524`). Both helpers exist in `@domain`
  (`attemptSummary`, `errorClassLabel`).
- **X6 P3 The panel on dark pages.** The card's colours are fixed light (`STYLES`, `extension/src/panel.ts:79`).
  Follow `prefers-color-scheme`, and Valkolakki's dark theme if the page marks one.
- **X7 P3 Grade all open tasks.** With several HVPs open, one button grades them one after another. It reads the
  page only and never clicks Valkolakki's controls.

### E.3 Tandem items (contract change first, then both sides)

The contract PR before Round 3 adds the shapes in the "Contract" column for T12–T17. An item with "none" needs no
contract change, but its app half waits for the domain export it names.

| ID | What | Contract | Server / prompts / domain | App / extension |
|---|---|---|---|---|
| T12 P2 | **API keys from the app, with a key test.** Portable users paste keys into `app\.env` in Notepad, and a typo shows up only at the first grade | `PUT /api/settings/api-keys` body `{ deepseek?, gemini? }` (an empty string removes a key); `POST /api/health/check-keys` → `{ success, keys: ApiKeyCheck[] }` with `ApiKeyCheck { provider, set, result?: 'ok' \| 'invalid' \| 'no_balance' \| 'unreachable', balance?: { amount, currency } }`. Never a key value in a response | Write `.env` atomically, keeping its other lines; accept the request only from the app's own origin, not the extension; update `process.env` and reset the Gemini client, so no restart is needed. The check calls DeepSeek's balance endpoint and Gemini's model list | App: an "API keys" card on Setup with password fields, Save and Test, and a low-balance warning |
| T13 P2 | **Correct a grade.** The only fix for a wrong grade is to delete or regrade it, and a known-wrong score keeps counting in Skills | `correction?: { totalScore, note?, correctedAt }` and `updatedAt?` on the grade (sync's "newer `createdAt` wins" never carries a later edit, `server/sync/merge.ts:55`); `PUT` and `DELETE /api/revisions/:id/correction` | Server: the routes (0 ≤ score ≤ max), set `updatedAt`, merge by `updatedAt ?? createdAt`. Domain: `effectiveScore(grade)`, used by skill stats and progress. Prompts: PT7 reads corrected grades as eval cases | App: "Korjaa pisteet" on the grade page and a "korjattu" badge in lists. Panel: shows the corrected score |
| T14 P2 | **Open a task from the Skills page, titled in the UI language.** Evidence rows are plain text, titled "… · Task 3" even in the Finnish UI (`shared/domain/skillStats.ts:120-122`) | `SkillEvidenceItem.revisionId?`, `taskId?`, `examTitle?` | Domain fills them | App: each row links to `#/answers/<id>`, its title built from the fields |
| T15 P2 | **Errors in the panel's language.** Server messages are English (`server/grading/errors.ts:51`), and the Finnish panel shows them as they are (`extension/src/content.ts:176, 198`) | `ErrorCode` (`no_api_key`, `invalid_key`, `no_balance`, `rate_limited`, `overloaded`, `timeout`, `truncated`, `too_large`, `bad_request`, `grades_unreadable`, `other`); `ApiErrorResponse.code?`; a typed `GradeJobStatusResponse` (untyped today) with `code?` | Server sets the codes | Panel and app: fi / en text per code, with the server's message as the detail |
| T16 P2 | **What a grade cost.** Token use is only printed to the server console (`server/providers/deepseek.ts:24`, `server/providers/gemini.ts:19`) | `GraderInfo.usage?: { inputTokens, cachedInputTokens?, outputTokens, reasoningTokens?, costUsd? }` | Server fills it from the reply (one price table, overridable in `.env`). Domain: `costSummary(grades, { since })` | App: the cost in the grader badge, and "tässä kuussa 0,42 $ (37 arviota)" on Setup. Panel: the cost in the footer |
| T17 P2 | **Regrade from the app, and a second opinion.** A grade keeps its text (T1), but regrading still needs Valkolakki open | `RevisionSubmission.mathLevel?` and `language?` (not stored today); `POST /api/revisions/:id/regrade` body `{ provider?: GraderProvider }` → 202 `{ jobId }`, polled like a grade | Rebuild the request from `submission` (the math level from the exam key for older grades); refuse when `imageCount > 0`, since images aren't stored; `provider` picks the model for a second opinion | App: "Arvioi uudelleen" and "Toinen mielipide" on the grade page, with both scores side by side when they differ by 2 p or more |
| T18 P2 | **Redo queue** (needs S9) | none | — | App: a "Kertaus" page (`#/review`) with the tasks that are due and "Avaa Valkolakissa" |
| T19 P2 | **Where the points go** (needs S8) | none | — | App: a Skills page card, e.g. "Laskuvirheet: 34 % menetetyistä pisteistä" |
| T20 P3 | **Projected exam result** | none | Domain: `projectExam(group, boundaries)` | App: enter an exam's grade boundaries (kept in the browser) and see the projected grade for the tasks done |
| T21 P3 | **Live refresh.** The Answers list refreshes only when its tab gets focus (`app/hooks/useGrades.ts:52-56`), so a window open next to Valkolakki stays out of date | Event names for `GET /api/events` (server-sent events) | Server: `revisions-changed` after a save, delete, import or sync merge | App: refetch on the event, keeping the focus refresh as a fallback |
| T22 P3 | **Tell a regrade from a better answer.** An attempt doesn't record whether the answer changed, so regrading the same answer looks like progress | `RevisionAttempt.answerChanged?` | Storage compares the submissions | App: "sama vastaus" on such attempts |
| T23 P3 | **Signed updates.** Every portable copy installs what `latest.json` lists, and the SHA-256 it checks comes from the same release | `LatestReleaseManifest.signature?` | Infra signs `latest.json` in the release job (the key in a repository secret); the server checks it with a public key built in, and refuses a bad signature once releases carry one | — |
| T24 P3 | **More subjects** (biology, geography) | `Subject` gains values; every lane's `switch` on it needs a case, so it takes a round of its own | Domain: a skills file. Prompts: the subject's rules | Extension: the exam slug map. App: labels |

---

## Rounds

| Round | Agents | Items |
|---|---|---|
| 0 | 1 (lane `all`) | A1–A9 |
| 1 | 5 in parallel | **server** L1–L8 · **prompts** PT1–PT3 · **domain** S1–S6 · **app** U1–U6 · **extension** E1–E3, X1, X3 |
| between | 1 (lanes `infra` + `contract`) | Contract shapes for T1–T10, `npm run setup` (T10), `Needs:` dependencies from Round 1 PRs, root README update |
| 2 | 5 in parallel | Each lane's half of T1–T10, plus L6's extension-ID pinning |
| after 2 | 1 (app) | Swap the app's temporary stand-ins (`app/lib/pending-domain.ts`) for the domain exports merged in Round 2 |
| before 3 | 1 (lane `contract`) | Contract shapes for T12–T17 |
| 3 | 5 in parallel | **server** L9–L17 and its halves of T12, T13, T15, T16, T17 · **prompts** PT4–PT7 · **domain** S7–S11 and its halves of T13, T14, T16 · **app** U7–U9 and its halves of T12, T13, T15, T17 · **extension** E4, X4–X7 and its halves of T13, T15, T16 |
| after 3 | 1 (app), then 1 (infra) | App: the halves that need Round 3's domain exports (T14, T16's monthly cost, T18, T19, S10's labels, S11's freshness). Infra: README changes from the Round 3 PRs, `.env.example` for L11, minor version bump |
| later | one item per round | T20–T24, each with its contract change before its round |

## Verification

- **Round 0:** the A2 snapshots pass unchanged after the move. `npm run verify` passes. `npm run build && npm start`
  serves the app, and `curl -s 127.0.0.1:3000/api/health` answers. A Playwright screenshot of `/#/answers` shows the
  sample grade. `npm run build:extension && npm run test:extension` pass.
- **Every lane PR:** CI is green, including the lane check. Every P1 fix comes with a test that fails without it,
  for example:
  - S1: "Derivaatta ja ääriarvo" → `calculus`;
  - S2: "electromagnetic induction" (physics) → `magnetism`;
  - L1: a corrupt file → an error instead of an overwrite;
  - L2: a truncated reply → the next model.
- **Round 3:** every P1 and P2 logic fix comes with a test that fails without it, for example:
  - S7: `\int_0^1 x dx` and `x \leq 3` each stay one math segment;
  - L9: a Finnish grade whose reply lacks `whatIsCorrect` contains no English filler;
  - L11: with `EXTENSION_ID` unset, another extension's origin gets a 403 and YO Grader's pinned ID passes;
  - L12: a remote grade without tasks is skipped, with a warning;
  - T13: a correction made on one computer reaches the other (merge by `updatedAt`).

  Prompt changes (PT4–PT6) come with eval results before and after, or the PR says that no API key was available.
- **After each round's merges:** `npm run verify` passes on `main`. As a smoke test, grade one sample answer with
  `curl -X POST 127.0.0.1:3000/api/grade-answer` (with an API key set) and check it in the app and in the extension
  panel.
