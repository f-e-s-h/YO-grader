# YO Grader: improvement plan and lane layout

This plan lists every improvement found in a full read of the repository, with logic kept apart from UI/UX, and the
folder layout ("lanes") that lets 3–5 agents work in parallel without merge conflicts. The agent prompts for each
round are in [`agent-prompts.md`](agent-prompts.md).

- Line references (`file:line`) in Parts A–D are to commit `ef6ca31`, before Round 0 moves the files. Part E (Round
  3) is a second full read, and its references are to commit `3930578` (version 0.4.0).
- Item IDs (L1, PT2, S3, U1, E2, X1, T4…) are stable. Agents, PRs and commits refer to them. The letters name the
  part: **L** server logic, **PT** prompt text, **S** shared logic (`shared/domain/`), **U** app interface, **E**
  extension logic, **X** extension interface, **T** tandem (several parts change together). The number is the order in
  which items were added, not their importance.
- Priority: **P1** fix first, **P2** worthwhile, **P3** nice to have.
- **[verified]** (Parts B–D) and **bug (ran)** (Part E) mean the bug was reproduced by running the code, not only
  read. Part E also tags each item as a bug, a simplification, a guess or an add-on (see its introduction).
- Baseline at `ef6ca31`: `npm run lint` passes and the 5 extension tests pass.

## How to use this plan

1. Merge the branch that adds `docs/plan/` into `main`, so every agent can read it.
2. **Round 0:** run one agent with the Round 0 prompt. Review and merge its PR. Before you pull it on your own
   computer, copy `data/revisions.json` somewhere safe (see A5).
3. **Round 1:** run the 5 lane agents in parallel, one per lane. Merge their PRs in any order. Every PR must pass
   CI, including the lane check.
4. **Between rounds:** run one agent with the contract prompt and merge it.
5. **Round 2:** run the 5 lane agents again.
6. **Round 3** (fixes and simplification, no contract PR first): run the server, domain, app and extension agents
   (Part E); the prompts agent is optional (PT7, then PT4–PT5 only with eval results). When their PRs are merged, run
   one app agent and one server agent for the halves that need Round 3's domain exports, then infra for the README.
   **Done** in 0.5.0, except the optional prompts agent: see "Status after Round 3" in Part E.
7. **Round 4** (no contract PR first), on two branches. **Dark mode** (U9 and X6) alone on its own branch, merged
   first. **The rest** on another branch: PT8, PT6 and PT4 can start at any time, U10 only after the dark mode merge,
   because both change the Setup page, `LoadError.tsx` and the app's texts. Infra's README update goes with the rest.
8. **Rounds 5–11** (decided 28 December 2026): the "Rounds" table lists them in order. One agent works through them, one
   PR per round, each started when the one before is merged. Contract shapes for all of them are in contract
   0.6.0, merged first, 0.8.0 (T28) and 0.9.0 (T16: what a replaced grade cost).
9. **When there are answers with trusted points:** PT7, then PT5 and E5 (E.3).
10. **Not planned:** T23 (needs a signing key), T24 and T26. They stay in the wishlist (Part E.4).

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

The two later ideas from the first read are in Part E's wishlist: the "careful mode" that grades twice is part of
T17 (a second opinion needs a second provider, T26), and the projected exam grade is T20.

---

## Part E: Round 3 and the wishlist (second read at `3930578`)

Rounds 0–2 and T11 are merged. This part lists what a second full read of every lane found at commit `3930578`
(0.4.0), and line references here are to that commit. IDs continue the existing series (L9 follows L8).

**Nothing in this part is needed for 0.4 to work.** Each item says what kind it is:

- **bug (ran)**: reproduced by running the code at `3930578`.
- **bug (read)**: plain from the code, no run needed.
- **simplify**: less code or fewer moving parts; grading works as before.
- **guess**: might help; measure before and after (the eval for prompts, the server log for providers).
- **add-on**: a new feature; nothing is broken without it.

Round 3 takes the bugs that need no contract change, and the simplification. Guesses go in only with measurements.
Add-ons wait in E.4 until picked. Within each group, logic is kept apart from UI/UX; an idea that needs both is a
tandem item.

### Status after Round 3 (checked at `ae0a38d`)

| Status | Items |
|---|---|
| **Done** | L9, L10, L11, L12, L19, L20 (server) · S7, S10, S12 (domain) · U7 (app) · E4, X4 (extension) · T25 (all lanes; README, `.env.example` and setup texts in 0.5.0) |
| **Partly done** | S9 and T18: the practice queue covers most of them (see E.4). S10's evidence titles ("· Task 3") wait for T14 |
| **Left alone on purpose** | L19 in `storage.ts`: it keeps its own skill-tag rule, because `resolveTaskSkills` drops tags it can't map and a save would write that loss back |
| **Done in Round 4** | U9 and X6 (PR #31, built further than planned: an Appearance panel with colours, and the panel reads the page's background; PR #35: the panel takes Valkolakki's theme colours, checked on the real site in all seven themes. In the README) · PT8, PT6, PT4 (not measured: that needs PT7) |
| **Done, the last part of Round 4** | U10 (below) and T25's exit: Gemini is removed |
| **Done in Round 5** | T12: API keys from the app, with a key test |
| **Done in Round 6** | Daily sheet: S9, S13, T27, T18 |
| **Done in Round 7** | Task index: T28 |
| **Done in Round 8** | Housekeeping: L14, L15, L16, L17 |
| **Done in Round 9** | Fix and redo grades: T13, T14, T16, T17, T22 |
| **Done in Round 10** | Where you stand: S8, S11, T19, T20 |
| **After that** | Rounds 7–11, in the order of the "Rounds" table: the task index first |
| **On hold** | PT7 until there are answers with trusted points; PT5 and E5 until PT7 can measure them |
| **Not planned** | T23, T24, T26 |
| **Dropped** | L13, T15 (see E.1) |

L9, L10 and S7 were checked by running the original reproductions again, the rest by reading the code and its tests.
L12's check runs in `server/sync/service.ts`, before `mergeRevisions`; `mergeRevisions` itself still trusts its input.

The redesign (PR #23: the practice queue as the home page, point blocks, motion) was not in this plan. It changes the
app and panel code that the references below point to, so find the code by name, not by line number.

- **U10 P2 bug (read), done: old hints left in the app and one README.** Found while checking Round 3:
  - app: the Setup page still tells the user to copy the extension's ID into `.env` (`setup.extension.idNote` in
    `app/i18n/fi.ts` and `en.ts`). Since L11 that isn't needed. Remove the tip and keep its second sentence (test the
    connection in the extension's options).
  - app: the "server isn't answering" texts (`load.errorBody`, `setup.server.down`), the empty state's first step and
    the Setup page's extension steps assume a git checkout (`npm run dev`, `npm run build:extension`). Portable users
    need `Start YO Grader.bat` and the `extension` folder. Same fix as X4: remember `installKind` from the last
    `/api/health`.
  - extension: `extension/README.md` still asks for `EXTENSION_ID` in `.env` (Set up, step 2) and says an empty one
    accepts any extension.

### E.1 Fixes

#### Logic

- **L9 P2 bug (ran): Finnish grades get English filler.** When the model leaves a text field out,
  `toGradingResult` writes "Steps and calculations verified against HVP.", "None. All criteria fulfilled." or
  "Deductions per YTL marking guide." whatever the feedback language (`server/grading/toGradingResult.ts:213-215`).
  The score-correction note next to it already comes in Finnish and English.
  - Fix: language-aware defaults, or an empty field that the UI hides. Test: a `fi` reply without `whatIsCorrect`.
- **L10 P2 bug (ran): a checklist that doesn't fit the task.** L3 checks that the earned points add up to the
  score, but not that the allocated points add up to the task's maximum: criteria worth 14 points on a 12-point task
  keep "High" confidence. Seen only in a test, not yet in a real grade.
  - Fix: when the allocated sum differs from `maxScore` (per part, when the part has one), confidence at most
    Medium and a fi/en note. Don't rescale the points.
- **L11 P2 bug (ran): any extension can read the grades.** The manifest `key` fixes the extension ID
  `oogelnpgkehpmjjmddlbbibeknfimnoh` (`extension/README.md:36-40`), yet with `EXTENSION_ID` empty, as it ships,
  another extension's origin gets `200` from `GET /api/revisions` (a website gets `403`; `server/security.ts:32`).
  - Fix: default to the pinned ID; `EXTENSION_ID="*"` accepts any extension (for a developer who re-keys it). Infra
    updates `.env.example` and the README after the round.
- **L12 P2 bug (ran): broken grades from the other computer are merged as they are.** `mergeRevisions` keeps any
  remote entry that has an id (`server/sync/merge.ts:47`); `{ "id": "bad1" }` alone is added. It takes a corrupted
  or hand-edited sync file.
  - Fix: run remote grades through the import check (`revisionProblem` in `routes/parseExportFile.ts`, moved to a
    module both use), skip the bad ones and name them in `SyncStatus.warnings`.
- **S7 P1 bug (ran): bare LaTeX commands are cut in half.** `parseLatexSegments` wraps unwrapped macros with an
  alternation in which short names come first and nothing checks the next character
  (`shared/domain/latexSegments.ts:27-28`):

  | Input | Becomes |
  |---|---|
  | `\int_0^1 x dx` | `$\in$` + "t_0^1 x dx" |
  | `x \leq 3` | `$\le$` + "q 3" |
  | `\infty` | `$\in$` + "fty" |
  | `\left( x \right)` | `$\le$` + "ft( x \right)" |
  | `a \cdots b` | `$\cdot$` + "s b" |

  All feedback in the app and the panel goes through it (via `parseRichText`), but only text the model wrote without
  dollar signs is affected; how often that happens is unknown.
  - Fix: a macro name must not be followed by a letter (`(?![A-Za-z])`); add `int`, `sum`, `lim`, `leq`, `geq`,
    `neq`, `left`/`right`, `cdots`, `Delta`. Tests with the five cases above.
- **S10 P2 bug (read): English labels in the Finnish UI.** `SKILL_LABELS` are fixed "English (Finnish)" strings
  such as "Calculus (Differentiaali- ja integraalilaskenta)", shown as they are in the Finnish UI
  (`app/components/SkillsView.tsx:308`, `app/components/GradeDetail.tsx:405`), and evidence titles end in
  "· Task 3" (`shared/domain/skillStats.ts:120-122`).
  - Fix: new export `skillLabel(key, 'fi' | 'en')` from one table per language; the app switches after the round.
    The evidence titles need new fields on `SkillEvidenceItem` (a contract change), so they wait for T14.
- **E4 P2 bug (ran): a screenshot that fails to load is dropped silently.** `loadImages` skips a screenshot that
  can't be loaded or shrunk, and every one after the eighth (`extension/src/images.ts:85, 93`). The model then reads
  "[kuva 3]" with no image 3, and a restored grade always shows as changed, because the saved image count is the
  number that arrived (`extension/src/restore.ts:30`).
  - Fix: return what was skipped; the panel says so ("1 kuva jäi pois") and the stale check compares against what
    was sent.

#### UI/UX

- **U7 P2 bug (read): Skills page counts ignore the subject filter.** The "Arvioidut vastaukset" card and "Laskettu
  N vastauksesta" count every grade even when one subject is chosen (`app/components/SkillsView.tsx:153, 186`).
- **X4 P2 bug (read): the wrong "start YO Grader" hint.** The panel and Options tell everyone to run `npm run dev`
  (`extension/src/content.ts:31, 46`, `extension/src/options.ts:26, 46`), but friends start the portable
  `Start YO Grader.bat`. Remember `installKind` from the last `/api/health` in `chrome.storage.local` and show the
  matching step, or both while it is unknown.

#### Needs a contract change, so not in Round 3

- **T15: dropped.** Server error messages are in English also in the Finnish panel. The main user prefers the English
  interface, so it isn't worth a contract change. Reopen it if someone who uses the Finnish interface asks.

#### Prompts, checked against YTL's scoring instructions

Found by comparing the prompts with the general rules at the start of YTL's published scoring instructions
(`https://tiedostot.ylioppilastutkinto.fi/kokeet/<date>_<subject>_fi/grading-instructions.html`, for example
`2026-03-18_M`, `2026-03-20_KE`, `2026-03-25_FY`). The extension sends only the task's own criteria, so the model never
sees these rules. They are YTL's own text, so they don't have to wait for an eval.

- **PT8 P1 bug (read): the math prompt doesn't explain YTL's scoring words.** The criteria use words with a defined
  meaning, and nothing in `prompts/` defines them. All four math exams checked (long math autumn 2024, spring 2025 and
  spring 2026, short math spring 2026) use `täsmälleen` and `riippumaton`, and the two from 2026 also `STOP`. The
  definitions are the same in all four. Spring 2023's guide is older: it has no `STOP` and no general precision rule,
  so write each definition as "when the HVP uses this word". Add to `subjects/math-common.md`, in our own words and
  naming the source:
  - Rows: a row ends in its points. `STOP` states a condition that must hold for any later points. `riippumaton`: the
    row is scored whatever the rows above it are. `yllä olevista riveistä riippumaton piste`: the same, but later rows
    do need this one. `täsmälleen`: the points need this step and the steps before it to be right, so no
    follow-through. `melko täsmälleen`: the numbers must be right, the reasoning may have gaps. `Johtopäätöksenä`:
    only if the reasoning before it holds.
  - Points: `1+1` or `1/1` splits a row. `[1 p.]` is also earned through the next row when that one is right; up to
    autumn 2024 ordinary points are written `1 p.` and these `(1 p.)`. `Alkupiste(itä)` is given only when nothing
    else was earned. `max N` is what an answer of that type gets when it has no other mistakes. `Vastaus riittää`: the
    right answer needs no reasoning.
  - Follow-through: a calculation error costs points on its own row; later rows can still be earned with the student's
    own numbers, unless `täsmälleen` or `STOP` says otherwise.
  - Precision: unless the criteria say otherwise, one significant figure more or fewer than the HVP's answer is fine.
  - The standard deductions, which come second to the task's own criteria: right answer in the wrong form, precision or
    unit −1; not simplified −2 in a simplification task and −1 elsewhere; copying error −1; rounding too early −1;
    incomplete notation −1, missing explanations −1 and a lot of irrelevant work −1 (each at most once); obvious
    typing errors 0. Several can apply to one task, but points already earned aren't lost.
  - Physics, one word: YTL deducts one point per answer when the significant figures differ from the HVP's;
    `subjects/physics.md` says it "may". The rest of the physics rules and the exam structures match YTL.
- **PT6 P1 bug (read): the chemistry prompt contradicts YTL on follow-through, and is thin.**
  `subjects/chemistry.md` lets later steps earn points after a wrong reaction equation. YTL stops the points when a
  central chemical principle is missing or wrong (*ei-VSE*): a stoichiometry error, the wrong limiting reactant or a
  wrong substance in the equation. After other mistakes the points go on (*VSE*). Fix that rule and add the rest of
  YTL's general chemistry rules:
  - Deductions of 0–3 p.: 0 for rounding or copying errors that don't change the result; −1 for those that do and for
    one small mistake in a structural formula; −2 for unit conversions, a systematic mistake in a structural formula
    and other larger mistakes that don't break a chemical principle.
  - Equations: smallest whole-number coefficients, no oxidation numbers, states given. Organic equations use structural
    formulas and need no states. Every way of drawing a structural formula is accepted.
  - Calculations: how the result was reached must be clear, but long intermediate steps aren't needed, and CAS is
    allowed. Results have the precision of the given values, with units.
  - Graphs: axis names, units and scale, a suitable line, and the points that matter marked (the equivalence point, the
    tangent used for a rate). Essays: macroscopic, microscopic and symbolic level, and use of the material given.
  - The exam's structure, as in `physics.md` (1 + 4 of 7 + 2 of 3 tasks; 20, 15 and 20 p.; 120 p. in all).
- **PT4 P2: explain the extension's markers.** The answer text contains `[kuva N]` where screenshot N was pasted,
  `[2.1]` labels when one HVP covers several answer fields, and `(tyhjä)` for an empty field
  (`extension/src/extract.ts`). The prompt says only that the images come "after the text", in answer order. Say what
  each marker means. **Don't** write that image N is the N-th attachment: `loadImages` leaves out a screenshot it can't
  read, so with `[kuva 2]` missing, `[kuva 3]` is the second attachment. When `buildTypedAnswerUserPrompt` counts more
  markers than `imageCount`, it says how many are missing and that the numbers may not match, and asks the model to
  name it in `confidenceNotes`. Test: three markers and two images.

### E.2 Simplification

- **T25 P2 simplify: bench Gemini.** Gemini is the backup provider (`server/grading/attempts.ts`), but the main user
  runs DeepSeek only. With no `GEMINI_API_KEY` set, Gemini is never called, so benching changes the code, the UI and
  the docs, not anyone's grading. Benched means:
  - **Frozen:** no new Gemini work. L13 is dropped; T16 (cost) and T17 (regrade) are DeepSeek only.
  - **Hidden:** the Setup page (`app/components/SetupView.tsx`), the extension's Options page
    (`extension/src/options.ts`), the README and `.env.example` show DeepSeek only. A Gemini row appears only while a
    Gemini key is set.
  - **Still working when a key is set.** Fixes install by themselves (T11), so a friend who grades with Gemini only
    must not lose grading in a patch release. The startup log says "Gemini (benched)".
  - **Exit, decided 28 December 2026: remove it.** Nobody grades with Gemini only. When only `GEMINI_API_KEY` is set,
    the error says that Gemini was removed and a DeepSeek key is needed. Removing means deleting
    `server/providers/gemini.ts`, `geminiRetryAfterMs`, the Gemini branch in `server/grading/errors.ts` and the
    `@google/genai` dependency (13 MB in `node_modules`, bundled into every portable `server.cjs`). The contract keeps
    `'Gemini'` in `GraderProvider` and `providers.gemini` in `HealthResponse`, because old grades and old apps read
    them.
  - Without Gemini, a DeepSeek outage has no backup: `deepseek-v4-pro` still falls back to `deepseek-flash`, but
    both are DeepSeek. T26 (OpenRouter) is the way back to a second provider.

  | Lane | Round 3 half |
  |---|---|
  | server | The no-key messages name `DEEPSEEK_API_KEY` only (`server/grading/errors.ts:54`, `attempts.ts:27`); `describeGradingSetup` says "Gemini (benched) as backup". The cascade and `/api/health` stay as they are |
  | app | Setup (`app/components/SetupView.tsx:94-101`) and the i18n texts: DeepSeek only; the Gemini row and the "Gemini on varalla" note only when `providers.gemini` is true |
  | extension | Options (`extension/src/options.ts:23, 43, 98`): the same rule |
  | infra (after) | README and `.env.example`: Gemini moves to a short "benched" note |

- **L19 P3 simplify: one copy of each shared rule.** The server has its own copies of rules that `@domain` already
  exports:
  - `normalizeErrorClass` (`server/grading/errorClass.ts`) is the same function as `toErrorClass`
    (`shared/domain/errorClasses.ts`);
  - "same Valkolakki task" is written three times: `isSameValkolakkiTask` (`server/storage.ts`), `taskKey`
    (`server/sync/merge.ts`) and `valkolakkiTaskKey` (`shared/domain/attempts.ts`);
  - skill tags are resolved inline twice (`normalizeRevisions` in `server/storage.ts`, the skill loop in
    `toGradingResult`), while `resolveTaskSkills` in `@domain` is used by nothing.

  Round 3, server lane:
  - `toErrorClass` replaces `normalizeErrorClass` (same results; delete `grading/errorClass.ts` and move its tests).
  - `storage.ts` and `merge.ts` build grade keys with `valkolakkiTaskKey`. One difference, on purpose: today two
    Valkolakki grades of the same exam that both lack a task id count as the same task in storage; with the domain
    rule they don't. `merge.ts` keeps a key of its own for deletion records (they aren't grades), in the same
    `examKey#taskId` form. Tests: a regrade still folds into `attempts`; a deleted task still stays deleted.

  The skill tags wait until after the round, because the three copies differ: grading keeps the weakest performance
  of a repeated tag and falls back to the score; storage keeps a tag it can't map as it is and falls back to
  `strong`; `resolveTaskSkills` keeps the first and drops what it can't map. S12 settles the domain side, then the
  server's grading switches. Storage switches only if dropping old unmappable tags is acceptable (check on a real
  export).
- **L20 P3 simplify: delete storage's unused default store.** `server/storage.ts` creates a module-level store and
  exports `getRevisions`, `saveRevision` and `deleteRevision` from it; nothing imports them (the app builds its own
  store with `createRevisionStore`).
- **S12 P3 simplify: unused domain helpers.** Delete `subjectLabel` and `gradeTitle` (`shared/domain/grades.ts:3,
  21`) and their test lines; nothing else imports them, and S10 replaces them. Change `resolveTaskSkills`, which
  nothing calls yet, so a repeated tag keeps its weakest performance, as grading does; then L19's skill part can
  use it after the round.
- Checked and left alone: the removed upload flow left only `source: 'upload'` in the contract, which old grades
  still need.

### E.3 Guesses: measure first

- **PT7 P2 add-on, on hold: an eval that shows bias and consistency.** This is the tool for everything else in this
  group, and for the question of whether a cheaper model grades well enough. It waits until the main user has gathered
  answers with trusted points (a teacher's or a real exam's), about 10–15 or more. `prompts/eval/run.ts` prints only
  the mean absolute error, over two made-up cases. The proposed design:
  - **Separate from the real grades.** Today every eval grade is saved like any other, so it also lands in Practice
    and Skills. The run starts its own server on a free port with an in-memory store (`createApp({ store })`), no
    sync. `--server` stays for the old way.
  - **Cases from the user's own grades.** `--make-cases <export file>` writes one case per grade of an Export with
    text only (screenshots aren't stored) to the gitignored `cases.local/`, with an empty `trueScore` to fill in. Math
    cases can also be built from YTL's instructions, which list typical mistakes with their points.
  - **Repeats and direction.** `--repeat N` (default 3), a few at a time; per subject the average error, the signed
    bias and each case's spread. The spread needs no `trueScore`.
  - **Comparing.** `--out` and `--baseline`. A prompt change is measured alone and kept only if neither the error nor
    the spread gets worse.
  - Thinking mode ignores `temperature`, so repeats do vary. DeepSeek charges double on weekdays 01–04 and 06–10 UTC.
- **PT5 P2 guess, waits for PT7: criteria first, score last.** The output schema asks for `score` before
  `criteriaChecklist` (`prompts/output-schema.md`). Reorder: checklist → score → texts → skills and error type. Expect
  little: both models think before they write the JSON, and L3 already corrects a score that doesn't match the
  criteria. Count the score-correction notes before and after.
- **E5 P2 guess: the model never sees the pictures in the task or the HVP.** `questionText` and `extractHvp`
  (`extension/src/extract.ts`) drop images without a trace; only the student's own screenshots are sent. A task that
  asks about a graph or a diagram is graded without it, and the model isn't told. Smallest fix: leave a marker such as
  `[kuva tehtävässä]`, explained in `common-input.md`, so the model can say so in `confidenceNotes`. Sending the
  pictures moves the answer to `deepseek-flash`, because `deepseek-v4-pro` reads text only. Compare the two with PT7.
- **L13: dropped.** It was about Gemini's output limit and response schema; Gemini is benched (T25).
- **L14 P3 guess, done: retry a dropped connection once.** A network error has no HTTP status, so `callWithRetry` throws
  at once (`server/grading/retry.ts:42`) and the cascade jumps to the next model. Retry once after about a second.
  Not seen in practice; look for "fetch failed" in the server log first.
- **L15 P3 guess, done: one job per identical answer.** Two tabs, or a second click while a grade runs, start two jobs
  (`server/routes/gradeAnswer.ts:49-55`): two paid calls, and the second save turns the first into an "attempt"
  (`server/storage.ts:183`). Key running jobs by subject, exam, task and a hash of the answer, HVP and image
  sizes; a duplicate gets the running job's id. Not seen in practice; it costs one extra paid call when it happens.
- **L17 P3 guess, done: sync and shutdown housekeeping.**
  - Deletions are kept forever (`server/sync/service.ts:357`). Drop one once every computer's sync file is newer
    than it. Matters only after years of use. Built stricter: also over 90 days old, and no file still has the grade, since
    a computer can write its file before the deletion reaches it.
  - `GET /api/sync` checks about 50 drive paths synchronously on every call (`detect()`,
    `server/sync/service.ts:288`); an offline mapped drive could stall the server. Cache the result for a minute and
    check asynchronously, if a stall is ever seen.
  - Only Ctrl+C writes a pending sync change before exit (`server/index.ts:75`). Do the same on SIGTERM (the
    launcher forwards it) and SIGHUP (closing the window). A change lost this way syncs at the next start anyway.

### E.4 Wishlist (add-ons)

Pick from here when you want a feature; none of it fixes anything.

#### Logic

- **S8 P2 add-on, done: where the points go.** New export `pointsLostByErrorClass(grades, subject | 'all', since?)`: per
  error type, the tasks and the points lost, counting the latest grade of each task. The app card is T19.
- **S9 P3 add-on, done: spacing for the practice queue.** The redesign's `practiceQueue(grades)`
  (`shared/domain/practiceQueue.ts`) already lists tasks under 70 %, low-confidence grades and weak skills, most needed
  first, so a separate `redoQueue` isn't needed. What is missing is time: a task just failed is on top at once. Add a
  new export (or an optional `now`) that holds a `retry` item back until it is due, 1, 3, 7 or 21 days after its latest
  attempt depending on how many attempts it has. The app half is T18.
- **S11 P3 add-on, done: skills not practised lately.** The skill average weights tasks against the skill's own newest
  task (`shared/domain/skillStats.ts:72`). New export `skillFreshness(stat, now)`: days since the last task and a
  `stale` flag (over 45 days).
- **S13 P2 add-on, done: what goes on today's sheet** (needs S9; the app card is T27). New export
  `dailySheet(grades, { now, budgetPoints = 15, index? })`: the tasks to do today, chosen by code, not by a model.
  - **Budget in points, not tasks.** A YO exam gives about 3 minutes per point (6 h for 120 p), so 15 points is about
    45 minutes. The budget is a parameter from the start, so a length setting can come later. The first task always
    fits, even when it is worth more than the budget.
  - **When a skill is due:** counted from the newest task with that skill, by the skill's score on it
    (`skillScoreForTask`): under 50 % after 3 days, 50–80 % after 7, over 80 % after 21. Weakest due skill first.
  - **Interleaving:** no two tasks in a row share their weakest skill, and subjects alternate when more than one has
    something due.
  - **Which task:** one that S9 says is due again, or a task never done from the index (T28), which goes first when
    both fit (of a task in parts only its first undone part, since a later part often needs the earlier result). Never the same task again before S9's interval, and never one graded with Low confidence (that is a
    `check` in the practice queue).
  - **Stable all day without saving anything:** the choice uses only grades made before today (local time). A grade
    made today marks its task done and doesn't reshuffle the rest. Built with one addition: a regrade replaces the old
    grade and its skill tags, so the app also keeps the day's task keys in the browser (`keep`).
  - Not FSRS: it predicts recall of the same flashcard, while here every task of a skill is different, and there are
    too few grades per skill to fit it. Look again if YO Grader ever gets formula or definition cards.
- **L16 P3 add-on, done: model names from `.env`.** `DEEPSEEK_MODELS` (a comma list), and `DEEPSEEK_IMAGE_MODELS` for
  answers with screenshots, since a text-only model would ignore them, override the built-in list
  (`server/providers/deepseek.ts:13`), so a retired model can be swapped without a release.

#### UI/UX

- **U8 P3 add-on: moving around.** Previous and next task of the same exam on the grade page (also ← and →); the
  Answers filters kept in the URL (`#/answers?subject=physics&q=…`; `parseHash` reads only the path,
  `app/router.ts:12`).
- **U9 P1 add-on: dark mode in the app.** Wanted by the main user; Round 4, with X6. A control next to FI / EN:
  system (default), light, dark, remembered in the browser and set before the first paint, so a dark page doesn't
  flash white.
  - Colours: the tokens in `app/index.css` get dark values, and a new token `paper` (white, dark `#17171a`) replaces
    every `bg-white`, `#ffffff` and `bg-white/95`. Text on an `ink` fill becomes `paper`; text on the accent stays
    white. Set `color-scheme`, so scrollbars and form fields follow.
  - Dark values, shared with X6 (contrast on `paper` in brackets; text needs 4.5): `ink #f2f2f4` (16.0), `ink-2
    #cbccd2` (11.2), `muted #a5a7af` (7.5), `faint #7f818a` (4.6), `line #37373d`, `tint #232327`. The accent stays
    `#b8500f` with white text (5.0) in both. `faint` on `tint` is only 4.0, so text there uses `muted`.
  - Check every page in both themes, with the charts, the point blocks, KaTeX, the dot pattern, toasts and the update
    bar. The README's screenshots stay light.
- **X5 P3 add-on: attempts and error type in the panel.** "Yritys 3: 4 → 7 → 9 p" and the error type, as the app
  shows them (`renderResult`, `extension/src/panel.ts:524`; `attemptSummary` and `errorClassLabel` exist).
- **X6 P1 add-on: the panel follows Valkolakki's own dark mode** (with U9). Valkolakki has one (its "Teematin" menu)
  and its CSS sets the page's `color-scheme` from `--color-scheme`, so the panel needs no setting of its own. That was
  read from its CSS; check it on the real page with the theme switched before relying on it. Add
  `color-scheme: inherit` after `all: initial` on `:host` (without it the panel stays light; tried in Chrome), and make
  each colour in `C` and each literal in `STYLES` `light-dark(<light>, <dark>)` with U9's dark values, the light value
  first as the fallback for Chrome before 123. `options.html` follows the system. Test on a fixture page with
  `--color-scheme: dark` on `<html>`, and switch it while the panel is open.
- **X7 P3 add-on: grade all open tasks.** With several HVPs open, one button grades them one after another,
  reading the page only.

#### Tandem

| ID | What | Contract | Server / prompts / domain | App / extension |
|---|---|---|---|---|
| T12 P1 (Round 5, done) | **API keys from the app, with a key test.** Portable users paste keys into `app\.env` in Notepad, and a typo shows up only at the first grade | `PUT /api/settings/api-keys` body `{ deepseek? }` (an empty string removes the key); `POST /api/health/check-keys` → `{ success, keys: ApiKeyCheck[] }` with `ApiKeyCheck { provider, set, result?: 'ok' \| 'invalid' \| 'no_balance' \| 'unreachable', balance?: { amount, currency } }`. Never a key value in a response | Write `.env` atomically, keeping its other lines; accept the request only from the app's own origin; update `process.env`, so no restart is needed. The check calls DeepSeek's balance endpoint | App: an "API keys" card on Setup with a password field, Save and Test, and a low-balance warning |
| T13 P2 (done) | **Correct a grade.** The only fix for a wrong grade is to delete or regrade it, and a known-wrong score keeps counting in Skills | `correction?: { totalScore, note?, correctedAt }` and `updatedAt?` on the grade (sync's "newer `createdAt` wins" never carries a later edit, `server/sync/merge.ts:55`); `PUT` and `DELETE /api/revisions/:id/correction` | Server: the routes, `updatedAt`, merge by `updatedAt ?? createdAt`. Domain: `effectiveScore(grade)` for skill stats and progress. Prompts: PT7's `--from-backup` | App: "Korjaa pisteet" on the grade page, a "korjattu" badge. Panel: the corrected score |
| T14 P3 (done) | **Open a task from the Skills page, titled in the UI language.** Evidence rows are plain text, titled "… · Task 3" even in the Finnish UI (`shared/domain/skillStats.ts:120-122`) | `SkillEvidenceItem.revisionId?`, `taskId?`, `examTitle?` | Domain fills them | App: each row links to `#/answers/<id>`, its title built from the fields |
| T16 P2 (done) | **What a grade cost.** Token use is only printed to the server console (`server/providers/deepseek.ts:24`) | `GraderInfo.usage?: { inputTokens, cachedInputTokens?, outputTokens, reasoningTokens?, costUsd? }` | Server fills it (a price table, overridable in `.env`). Domain: `costSummary(grades, { since })` | App: the cost in the grader badge, today's and this month's totals on Setup ("today" rather than "since start", because updates restart the app). Panel: the cost in the footer |
| T17 P2 (done) | **Regrade from the app.** A grade keeps its text (T1), but regrading needs Valkolakki open. A second opinion from another model needs a second provider (T26) | `RevisionSubmission.mathLevel?` and `language?`; `POST /api/revisions/:id/regrade` → 202 `{ jobId }`, polled like a grade | Rebuild the request from `submission`; refuse when `imageCount > 0`, since images aren't stored | App: "Arvioi uudelleen" on the grade page |
| T18 P3 (done) | **Spacing in the practice queue** (needs S9). The page itself exists: `#/practice` | none | — | App: the queue shows what is due, and a line such as "3 tehtävää odottaa, seuraava huomenna" for the rest |
| T19 P2 (done) | **Where the points go** (needs S8) | none | — | App: a Skills page card, e.g. "Laskuvirheet: 34 % menetetyistä pisteistä" |
| T20 P3 (done) | **Projected exam result from past grade boundaries.** YTL publishes each sitting's grade boundaries (pisterajat) per subject. The projection uses the average of the last 3 sittings of the same season, spring or fall, as the student's own exam, since the two seasons differ. Boundaries are set after each sitting, so this is an estimate and the app says so | none | Domain: `shared/domain/examBoundaries.ts`, a table per subject (math long and short, physics, chemistry) and sitting (e.g. `2025K`, `2024S`) with each grade's lower limit, copied from YTL's published lists with the source and date in a comment, never made up; `averageBoundaries(subject, season, count = 3)`; `projectExam(grades, subject, boundaries)`: the share of points on the tasks done, scaled to the exam's maximum, and the grade it reaches. If the agent can't reach YTL's lists, the table stays empty and the feature hidden. The table needs new rows twice a year (infra or domain, between rounds) | App: on the Skills page per subject, "Arvioitu arvosana: M (≈ 78 / 120 p)", a spring / fall choice (default: the next sitting by date, kept in the browser), which sittings were averaged, and how many tasks it rests on. Hidden under 5 graded tasks in the subject |
| T21 P3 | **Live refresh.** The Answers list refreshes only on tab focus (`app/hooks/useGrades.ts:52-56`) | Event names for `GET /api/events` (server-sent events) | Server: `revisions-changed` after a save, delete, import or sync merge | App: refetch on the event |
| T22 P3 (done) | **Tell a regrade from a better answer** | `RevisionAttempt.answerChanged?` | Storage compares the submissions | App: "sama vastaus" on such attempts |
| T23 P3 | **Signed updates.** Copies install what `latest.json` lists, and its SHA-256 comes from the same release | `LatestReleaseManifest.signature?` | Infra signs `latest.json` in the release job; the server checks it with a built-in public key | — |
| T24 P3 | **More subjects** (biology, geography) | `Subject` gains values; every `switch` on it needs a case, so it takes a round of its own | Domain: a skills file. Prompts: the rules | Extension: the slug map. App: labels |
| T26 P3 | **OpenRouter, through one shared adapter.** DeepSeek and OpenRouter both take OpenAI-style chat-completions requests, so one `server/providers/openaiCompatible.ts` can serve both: DeepSeek becomes one configuration (base URL, key, models, `reasoning_effort`, its cache counts) and OpenRouter another (`OPENROUTER_API_KEY`, `OPENROUTER_MODELS`). The code stays about the same size and gains a backup with one key and access to many models, Gemini's included. Build it when a DeepSeek outage actually costs grades, or when PT7 shows that a cheaper model grades as accurately. Check OpenRouter's fees and whether the chosen model reads screenshots | `GraderProvider` gains `'OpenRouter'`; `HealthResponse.providers.openrouter?` | Server: the adapter, DeepSeek moved onto it, OpenRouter as the backup | App and Options: an OpenRouter row |
| T27 P2 (done) | **Daily sheet** (needs S9 and S13). The practice queue says what is weak, not what to do today. The sheet is about 45 minutes of real YO tasks, still graded on Valkolakki against the official HVP. It works with the tasks already done; T28 adds new ones. AI-made tasks are left out on purpose: the model would write the task, its HVP and the grade, with nothing official to check against. Consider them only if skills still run out of tasks after T28 | none | — | App: a "Tänään" card at the top of the home page: each task's exam, number, points and Valkolakki link, the total ("15 p ≈ 45 min"), and a tick when today's grade arrives. The skill's name stays hidden until the task is graded, because recognising the method is part of the exercise. When nothing is due, it says so and points to the practice queue |
| T28 P2 (done) | **Task index.** The app knows only the tasks that have been graded, so the sheet can't suggest a new one. When an exam is opened on Valkolakki, the extension notes which tasks it has. No scraping: only the page that is open is read, and the task text is never stored. An exam that hasn't been opened is never suggested, which keeps it fresh for a full mock exam. **Checked on the four spring 2025 exams (physics, chemistry, long and short math):** (1) the open page holds every task at once; (2) `inferSkillFromText` guesses the right skill for only 73 % of 55 hand-labelled tasks, and guesses one for tasks with no clear skill too. DeepSeek (`deepseek-flash`, one request per exam) got 96 % and 91 % in two rounds and said "none" for all 6 tasks without a clear skill, so **DeepSeek labels the tasks (decided)**. As built, without the model's reasoning step: 95–98 % in three rounds, in 3 seconds instead of minutes | `TaskIndexEntry { examKey, examTitle?, subject, mathLevel?, taskId, maxScore?, skills: string[], seenAt }`; `POST /api/task-index` body `TaskIndexRequest { examKey, examTitle?, subject, mathLevel?, tasks: { taskId, maxScore?, text }[] }`; `GET /api/task-index` → `{ success, entries }` (contract 0.8.0) | Server: the routes; one DeepSeek request in the background for an exam with tasks not in the index yet, the text dropped after it (a skill outside the subject's list counts as none, and nothing is saved when the request fails); and `data/task-index.json` written atomically, one entry per `examKey` + `taskId`. Not in sync or backups, since opening an exam rebuilds it. Domain: S13 takes the index and suggests only from exam types the student has grades in, so long and short math don't mix | Extension: one entry per task that has its own HVP and a text answer, with the same `questionId` a grade gets, and its text; sent once per exam opened; the new path in `ALLOWED_API_PATH`. App: passes the index to `dailySheet` (tasks without a skill are never suggested) and marks new tasks "uusi" |

---

## Rounds

| Round | Agents | Items |
|---|---|---|
| 0 | 1 (lane `all`) | A1–A9 |
| 1 | 5 in parallel | **server** L1–L8 · **prompts** PT1–PT3 · **domain** S1–S6 · **app** U1–U6 · **extension** E1–E3, X1, X3 |
| between | 1 (lanes `infra` + `contract`) | Contract shapes for T1–T10, `npm run setup` (T10), `Needs:` dependencies from Round 1 PRs, root README update |
| 2 | 5 in parallel | Each lane's half of T1–T10, plus L6's extension-ID pinning |
| after 2 | 1 (app) | Swap the app's temporary stand-ins (`app/lib/pending-domain.ts`) for the domain exports merged in Round 2 |
| 3 (done, prompts not run) | 4 in parallel, prompts optional | **server** L9–L12, L19 (error type, task key), L20, T25's server half · **domain** S7, S10, S12 · **app** U7, T25's Setup half · **extension** E4, X4, T25's Options half · **prompts** (optional) PT7, then PT4 and PT5 with eval results |
| after 3 (done) | 1 (app) and 1 (server), then 1 (infra) | App: S10's labels from `skillLabel`. Server: L19's skill tags through `resolveTaskSkills`. Infra: README and `.env.example` (L11's `EXTENSION_ID`, Gemini benched), minor version bump |
| 4, dark mode (done) | 1 (lanes `app` and `extension`), its own branch | U9, X6 |
| 4, the rest | 1 (lanes `prompts`, `app`, `extension`, `infra`), another branch | PT8, PT6, PT4 (done) |
| before 5 (done) | 1 (lanes `infra` + `contract`) | This plan's update, and contract 0.6.0: the shapes for T12, T13, T14, T16, T17, T21, T22 |
| 4, last part (done) | 1 (lanes `server`, `domain`, `app`, `extension`, `infra`) | U10, and T25's exit: remove Gemini |
| 5 (done) | 1 (lanes `server`, `app`, `extension`, `infra`) | T12: API keys from the app, with a key test |
| 6 (done) | 1 (lanes `domain`, `app`, `infra`) | Daily sheet: S9, S13, T27, T18 |
| 7 (done) | contract 0.8.0, then 1 (lanes `server`, `prompts`, `domain`, `app`, `extension`, `infra`) | T28: task index |
| 8 (done) | 1 (lanes `server`, `infra`) | L14, L15, L16, L17 |
| 9 (done) | contract 0.9.0, then 1 (lanes `server`, `domain`, `app`, `extension`, `infra`) | T13, T14, T16, T17, T22 |
| 10 (done) | 1 (lanes `domain`, `app`, `infra`) | S8 and T19, S11, T20 |
| 11 | 1 (lanes `server`, `app`, `extension`, `infra`) | U8, X5, X7, T21 |
| when there are graded answers | 1 (prompts) | PT7, then PT5 and E5 |
| not planned | from the wishlist | T23, T24, T26 |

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
- **Round 3:** every bug fix comes with a test that fails without it, for example:
  - S7: `\int_0^1 x dx` and `x \leq 3` each stay one math segment;
  - L9: a Finnish grade whose reply lacks `whatIsCorrect` contains no English filler;
  - L10: criteria allocated 14 points on a 12-point task give at most Medium confidence;
  - L11: with `EXTENSION_ID` unset, another extension's origin gets a 403 and YO Grader's pinned ID passes;
  - L12: a remote grade without tasks is skipped, with a warning;
  - E4: a skipped screenshot is reported, and the restored grade isn't marked as changed.

  Simplification (T25, L19, L20, S12) changes no behavior except the ones its item names: the existing tests pass
  unchanged apart from moved or deleted ones, and with `GEMINI_API_KEY` set a grade still falls back to Gemini when
  DeepSeek fails.
- **Round 4:** screenshots of every page and the panel in both themes, and no text under 4.5 : 1
  contrast in the dark one. The PR of the prompt changes (PT8, PT6, PT4) quotes the YTL rule each line comes from, and
  the snapshot diff shows nothing else. PT5 comes with eval results before and after, or it waits.
- **After each round's merges:** `npm run verify` passes on `main`. As a smoke test, grade one sample answer with
  `curl -X POST 127.0.0.1:3000/api/grade-answer` (with an API key set) and check it in the app and in the extension
  panel.
