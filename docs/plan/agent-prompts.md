# Agent prompts

Ready-to-paste prompts for the rounds in [`IMPROVEMENTS.md`](IMPROVEMENTS.md). Start each agent in its own session on a
fresh branch from `main`, and paste one prompt. The item IDs (L1, PT2, S3…) refer to `IMPROVEMENTS.md`.

| When | Prompts | Run |
|---|---|---|
| Round 0 | [Round 0](#round-0) | 1 agent, alone |
| Round 1 | [server](#round-1-server) · [prompts](#round-1-prompts) · [domain](#round-1-domain) · [app](#round-1-app) · [extension](#round-1-extension) | 5 agents in parallel |
| Between rounds | [Contract](#between-rounds-contract) | 1 agent, alone |
| Round 2 | [server](#round-2-server) · [prompts](#round-2-prompts) · [domain](#round-2-domain) · [app](#round-2-app) · [extension](#round-2-extension) | 5 agents in parallel |
| Round 3 | [server](#round-3-server) · [domain](#round-3-domain) · [app](#round-3-app) · [extension](#round-3-extension) · [prompts](#round-3-prompts-optional) (optional) | **Done**, except prompts (optional, not run) |
| After Round 3 | [app](#after-round-3-app) · [server](#after-round-3-server) | **Done**, infra included (0.5.0) |

| Round 4, dark mode | [dark mode](#round-4-dark-mode) | **Next**: 1 agent on its own branch, merged first |
| Round 4, the rest | [the rest](#round-4-the-rest) | 1 agent on another branch. The prompt fixes can start at any time, U10 after the dark mode merge |

**With 3 agents (Rounds 1–3):** paste the server, prompts and domain prompts into one session, replace their lane names
with `backend`, and run that next to app and extension.

**Merging:** merge a round's PRs in any order once CI is green. If the lane check fails on a PR, ask that agent to
move the out-of-lane change into its PR description under `Needs:` instead.

---

## Round 0

~~~text
You are the Round 0 agent for YO Grader (this repo). Your job is a behavior-preserving restructure that lets 5 agents
work in parallel later without merge conflicts. You may edit any file (lane `all`). Do not fix bugs or change
behavior: later lanes do that.

Read first: docs/plan/IMPROVEMENTS.md, all of Part A (items A1–A9) and the Verification section. Line references
there are to commit ef6ca31.

Work in this order, one commit per step, and keep `npm run lint` and `npm run test:extension` green after every
commit:

1. A2 snapshots, before anything else. Write node:test tests (run with `node --import tsx --test`) that save
   today's outputs as snapshot files and compare against them:
   - getTypedAnswerSystemPrompt for each subject (math, physics, chemistry) × mathLevel (pitka, lyhyt, undefined;
     math only) × language (fi, en);
   - buildTypedAnswerUserPrompt for one sample with and without images;
   - a table of about 40 phrases → canonicalizeSkill(phrase, subject) and inferSkillFromText(phrase, subject).
     Include these known-wrong cases so later fixes show up as diffs: "Derivaatta ja ääriarvo", "integraalin
     laskeminen", "trigonometriset yhtälöt", "ympyräliikkeen keskihakukiihtyvyys", and for physics
     "electromagnetic induction", "differential equations", "algebraic manipulation".
   Put the snapshots where they will live after the move (prompts/__snapshots__/, shared/domain/__snapshots__/).
2. A1 tooling. Run `npm install` and commit package-lock.json; delete bun.lock. Add devDependencies prettier and
   playwright, and move vite, @vitejs/plugin-react and @tailwindcss/vite to devDependencies. Add .editorconfig,
   .gitattributes (`* text=auto eol=lf`), and a .prettierrc that minimizes churn (try singleQuote, printWidth 120,
   trailingComma es5). Add a .prettierignore covering *.md, extension/test/fixtures/, dist/, extension/dist/,
   data/ and package-lock.json. Then run Prettier over the repo in a separate commit with no other changes.
3. A3 + A4 moves, using `git mv` so history follows:
   - src/ → app/, and index.html → app/index.html. Keep vite.config.ts at the repo root with root: 'app',
     build.outDir: '../dist' and emptyOutDir: true. server/index.ts's dev middleware must pick up that config;
     production still serves dist/.
   - src/types.ts → shared/contract/ (an index.ts that re-exports is fine).
   - src/constants/skills.ts and src/utils/skillMapping.ts → shared/domain/skills/, with one file per subject
     (math.ts, physics.ts, chemistry.ts) plus an index.ts. Keep every exported name and every behavior,
     including the cross-subject fallback in canonicalizeSkill: the A2 snapshot must still pass.
   - src/utils/skillStats.ts, src/utils/latexSegments.ts and src/utils/grades.ts → shared/domain/. Leave
     scoreToneClass (a Tailwind class helper) in app/.
   - server.ts → server/index.ts. Update the dev and build scripts and the esbuild entry.
   - server/gradingPrompts.ts → prompts/: one .md file per text block (common rules, each subject's rules,
     system template, output schema) plus prompts/loader.ts, which reads them at runtime from
     path.join(process.cwd(), 'prompts') and fills {{placeholders}}. It exports the same two functions and
     types as before. The A2 snapshot must stay byte-identical (watch trailing newlines and backslashes).
   - scripts/build-extension.mjs → extension/build.mjs.
   - Add tsconfig paths @contract/* → shared/contract/* and @domain/* → shared/domain/*, plus the matching
     resolve.alias in vite.config.ts. Rewrite cross-folder imports to them; extension imports of ../../src/...
     become @domain/... or @contract/.... tsx and esbuild read tsconfig paths, so check that both the server
     build and the extension build resolve them. Remove the old "@/*" path if nothing uses it.
4. A5 data. Run `git rm --cached data/revisions.json`, add `data/` to .gitignore, and copy the sample grade to
   shared/domain/__fixtures__/sample-revisions.json for tests. server/storage.ts must still create data/ and an
   empty file on first start.
5. A6 cleanup. Remove public/assets/aistudio/. Rewrite the index.html description: Valkolakki answers graded
   against the HVP; long and short math, physics, chemistry. Drop experimentalDecorators and
   useDefineForClassFields from tsconfig. Fix the "clean" script (no server.js). Update the README's "Project
   structure and scripts" section and its commands table, and add a note that data/ is no longer tracked.
6. A7 scripts:
   - "test": unit tests by glob over app/, server/, shared/ and prompts/ (**/*.test.ts), excluding the
     Playwright suite. A lane without tests must not fail the run; if Node's --test globbing can't do that,
     write tools/run-tests.mjs.
   - "test:extension": the existing Playwright suite.
   - "format" and "format:check" (Prettier).
   - "lint": tsc --noEmit on the root tsconfig.
   - "lane:check": node tools/check-lane.mjs.
   - "verify": format:check, lint, test, build, build:extension and test:extension, in that order.
7. tools/lanes.json and tools/check-lane.mjs. Use plain path prefixes (no glob library):
     app: app/        server: server/        prompts: prompts/       extension: extension/
     domain: shared/domain/        contract: shared/contract/
     backend: server/, prompts/, shared/domain/
     infra: tools/, .github/, docs/, public/, any file at the repo root, and extension/manifest.json
            (version bumps between rounds only; infra never runs alongside the lane agents)
     all: everything
   `npm run lane:check -- <lane>[,<lane>]` lists every changed path against the merge base with origin/main:
   committed, staged, unstaged and untracked, with renames counted as delete + add. It fails, naming each
   offending path, if any path is outside the given lanes. It accepts --base <ref> for CI.
8. A8 CI in .github/workflows/ci.yml:
   - a "verify" job on push and pull_request: Node 22, npm ci, npx playwright install --with-deps chromium,
     npm run verify;
   - a "lane" job on pull_request: checkout with fetch-depth 0. Read the PR title through an env var
     (PR_TITLE: ${{ github.event.pull_request.title }}), never inline it into the script. Take the lane list from
     a leading "[lane]" or "[lane,lane]" and run lane:check with --base origin/${{ github.base_ref }}. Fail with
     a clear message if the prefix is missing.
9. A9 agent docs.
   - A root CLAUDE.md: what YO Grader is (2 lines); the lane table; the 8 rules from IMPROVEMENTS.md Part A; the
     commands; the PR title format "[lane] Round N: summary"; and the PR description template with these
     sections: Items (IDs), Tests, Needs:, README changes:, Notes for other lanes.
   - In each lane folder (app/, server/, prompts/, extension/, shared/domain/, shared/contract/): a short
     CLAUDE.md (what the lane owns, its key files, its conventions, what it must not touch) and a README.md with
     developer docs. Move the extension's existing README content into extension/README.md if it isn't already
     there.
   - Conventions to include:
     - domain: pure TypeScript with no Node or DOM APIs; during a round, add new exports instead of changing
       existing ones.
     - prompts: the snapshot tests guard the prompt text. Update a snapshot only on purpose, and list the text
       change in the PR.
     - server: never log API keys, and keep API response shapes unless the contract changed.
     - extension: it only reads Valkolakki; every page selector lives in SELECTORS; run npm run test:extension.
     - app: Tailwind, and no new dependencies inside a round.

Verify before finishing (all must pass):
- the A2 snapshots, unchanged since step 1;
- npm run verify;
- npm run build && npm start, then curl -s 127.0.0.1:3000/api/health;
- a Playwright screenshot of http://localhost:3000/ that shows the sample grade on the Answers page (copy the
  fixture to data/revisions.json temporarily, and don't commit it). Check that Tailwind styles are applied;
- npm run lane:check -- all.

Then push and open a PR into main titled "[all] Round 0: lane layout, tooling, CI". In the description, list A1–A9,
and add a warning at the top: before pulling this, users must back up data/revisions.json, because the commit
untracks it.
~~~

---

## Round 1: server

~~~text
You are the server-lane agent for YO Grader, Round 1. Lane: server. You may edit only files under server/.

Read first: CLAUDE.md, server/CLAUDE.md, and in docs/plan/IMPROVEMENTS.md items L1–L8. Line references there are to
commit ef6ca31; Round 0 moved server.ts to server/index.ts.

Rules: edit nothing outside server/, and don't add dependencies. If you need either, write it in the PR under
Needs:. Keep every API route and response shape as it is: the contract is frozen this round. The extension's polling
timeout is 4 minutes (extension/src/content.ts, POLL_TIMEOUT_MS). Read it but don't change it.

Do, each with node:test tests in server/ that fail before your change:
- L1: getRevisions must not turn a corrupt file into []. Make the read throw a clear error, and make
  GET /api/revisions answer 500 with a message saying data/revisions.json is unreadable and a .bak exists. A save
  never overwrites a file it could not parse. Write atomically (temp file + rename), keep data/revisions.json.bak
  of the previous good file, and serialize writes with a promise queue. Test: a corrupt file is left
  byte-identical after a save attempt.
- L2: providers report truncation. DeepSeek choices[0].finish_reason === 'length' and Gemini
  candidates[0].finishReason === 'MAX_TOKENS' throw a TruncatedOutputError, and the cascade moves on to the next
  model. Test it with stubbed providers.
- L3: in toGradingResult, coerce numbers and clamp each criterion's pointsEarned to 0..pointsAllocated. If the
  criteria sum differs from the score, use the sum (still clamped to maxScore), set confidence to at most Medium,
  and append a short note to confidenceNotes. Tests cover string numbers, over-allocation and a sum mismatch.
- L4: one deadline for the whole cascade, GRADING_DEADLINE_MS = 210_000. Each provider call gets an AbortSignal
  for the remaining time; when it runs out the job fails with a friendly "Grading took too long" message. The
  deadline must stay under the extension's 4 minutes.
- L5: a body over the JSON limit returns 413 with a clear message ("The answer's images are too large…").
- L6: (a) Host-header allowlist: localhost:PORT and 127.0.0.1:PORT only, else 403; it applies to every route.
  (b) Optional EXTENSION_ID env var: when set, accept only Origin chrome-extension://<EXTENSION_ID>; when unset,
  keep today's behavior. Document it in server/README.md, and put "add EXTENSION_ID to .env.example" under Needs:.
- L7: decide retries from err.status (429, 503, and 500/502/504 if you can justify it), not from substrings of
  the message; honor Retry-After up to the deadline. Keep the friendly error messages.
- L8: split server/index.ts routes into server/routes/*.ts and gradingService into small modules (retry,
  model-JSON parsing, attempt list, providers). Add unit tests for parseTypedAnswerBody, robustJsonParse and
  toGradingResult.

Before finishing: npm run verify, and npm run lane:check -- server. Start the server and curl /api/health and
/api/revisions. Push and open a PR into main titled "[server] Round 1: storage safety, truncation, validation,
deadline, hardening". Use the PR template from CLAUDE.md.
~~~

## Round 1: prompts

~~~text
You are the prompts-lane agent for YO Grader, Round 1. Lane: prompts. You may edit only files under prompts/.

Read first: CLAUDE.md, prompts/CLAUDE.md, and in docs/plan/IMPROVEMENTS.md items PT1–PT3. The prompt text now lives
in prompts/*.md, loaded by prompts/loader.ts, and snapshot tests guard it. When you change text on purpose, update
the snapshot and show the change in the PR.

Rules: edit nothing outside prompts/; no new dependencies (write them under Needs:). Keep the JSON output schema's
field names: the server parses them, and the contract is frozen this round.

Do:
- PT1: split the math rules into common math principles plus a structure block per level (pitkä / lyhyt). The
  lyhyt prompt must not contain the long-math structure ("13 tasks", "ALWAYS follows this exact structure").
  Don't write a short-math exam structure from memory; if you're not certain of it, say the maximum score comes
  from the request or the HVP. Add a test that checks the lyhyt prompt for the long-math structure text.
- PT2: in the physics rules, remove the "Score: 13 / 15" text format and the "use code execution" instruction.
  Soften the "ALWAYS 15 / 20 points" statements to "normally", and say the request's maximum score wins. Check
  the math and chemistry rules for the same kind of leftovers.
- PT3: add prompts/eval/:
  - a README.md;
  - a case format, cases/*.json: { subject, mathLevel?, questionId, questionText, answerText, hvpText,
    hvpVersion?, maxScore, trueScore, source }, with 2 small, clearly made-up example cases;
  - prompts/eval/.gitignore ignoring cases.local/ for real answers;
  - run.ts: talks to a running server over HTTP (POST /api/grade-answer, then poll
    /api/grade-answer/status/:id) rather than importing server code, and prints each case's score against
    trueScore and the mean absolute error per subject. It also accepts --cases <dir>.
  Note in the README that each run costs API credits. Put "npm script eval → tsx prompts/eval/run.ts" under
  Needs:.

Before finishing: npm run verify, npm run lane:check -- prompts. Push and open a PR into main titled "[prompts] Round
1: math levels, physics cleanup, eval set". In the PR, quote each prompt text change as before → after.
~~~

## Round 1: domain

~~~text
You are the domain-lane agent for YO Grader, Round 1. Lane: domain. You may edit only files under shared/domain/.

Read first: CLAUDE.md, shared/domain/CLAUDE.md, and in docs/plan/IMPROVEMENTS.md items S1–S6. The server, the app
and the extension all import this code.

Rules: edit nothing outside shared/domain/, and add no dependencies. Don't change the signature or return type of
any existing export, because other lanes use them this round; add new exports instead. shared/contract/ is frozen,
so SkillStat keeps its fields and its statusType values.

Do, each with node:test tests that fail before the change:
- S1: replace the \b…\b stems in inferSkillFromText (math and physics) with prefix matching and (?:^|[\s_\-])
  boundaries, like the chemistry patterns. Expected: "Derivaatta ja ääriarvo" → calculus, "integraalin
  laskeminen" → calculus, "trigonometriset yhtälöt" → trigonometry, "ympyräliikkeen keskihakukiihtyvyys" →
  circular_motion. Make sure common words don't now match too eagerly (e.g. "sini" inside other words); add
  negative cases.
- S2: canonicalizeSkill(raw, subject) returns only keys from SKILLS_BY_SUBJECT[subject], or null. Physics
  "electromagnetic induction" → magnetism, "differential equations" → null. Careful: the physics partial
  matchers test "elec" before "magnet", so "electromagnetic" currently lands on electricity. Callers already fall back to
  inference when every tag is null; check that this is still true.
- S3: export SKILL_THRESHOLDS = { minEvidence: 3, weakBelow: 65, masteredFrom: 70 } and
  classifySkill(average, observations). computeSkillStatistics sets statusType from it (same three values).
- S4: per-skill score for a task: start from the task's percentage and adjust it with the skill's own tag
  (strong → at least 80, weak → at most 40, adequate → between 40 and 80). Weight recent tasks more, with a
  60-day half-life by date. observations stays the raw count. Also, an evidence item's notes should be the
  pointsLostExplanation when the task lost points, otherwise whatIsCorrect. Document the formula in a comment and
  in shared/domain/README.md.
- S5: new export parseRichText(text) for markdown (bold, italics, ordered and unordered lists, paragraphs)
  together with the existing $…$ / $$…$$ math. Return a small typed block/inline tree defined and exported here.
  Leave parseLatexSegments untouched.
- S6: update the Round 0 skills snapshot on purpose (list every changed row in the PR), and add tests for
  computeSkillStatistics (with shared/domain/__fixtures__), groupByExam, formatPoints, parseLatexSegments and
  parseRichText.

Before finishing: npm run verify, npm run lane:check -- domain. Push and open a PR into main titled "[domain] Round 1:
skill matching fixes, consistent thresholds, parseRichText". Under "Notes for other lanes", describe
SKILL_THRESHOLDS, classifySkill and parseRichText for the Round 2 agents.
~~~

## Round 1: app

~~~text
You are the app-lane agent for YO Grader, Round 1. Lane: app. You may edit only files under app/.

Read first: CLAUDE.md, app/CLAUDE.md, and in docs/plan/IMPROVEMENTS.md items U1–U6. Line references there are to
commit ef6ca31; src/ is now app/.

Rules: edit nothing outside app/, and add no dependencies (no router library: write a small hash router). Use only
domain exports that exist on main today; new ones (SKILL_THRESHOLDS, parseRichText) arrive in Round 2. The API and
contract are frozen this round.

Do:
- U1: hash routes #/answers, #/answers/<id> and #/skills, with Back/Forward working. An unknown id shows "Grade
  not found" with a link back. Default route #/answers.
- U2: a failed /api/revisions load shows an error banner with Retry, instead of the empty state. Show a loading
  skeleton while loading. The empty state appears only after a successful load with zero grades.
- U3: on the Answers page, add subject filter chips, a "low confidence only" toggle, and a search box over the
  title, exam and feedback text. Make the delete button visible without hover (touch and keyboard). Replace
  window.confirm with an Undo toast: hide the grade at once and send the DELETE after about 6 seconds unless Undo
  is pressed.
- U4: on the Skills page, hide rows without data behind "Show N skills without data". Remove the raw skill key
  line. Use plain-language KPI captions. Add aria-expanded on expandable rows. Take every count and filter from
  row.statusType; for "mastered" use statusType === 'solid_performance' && averagePerformance >= 70 with a local
  constant, and add a TODO to switch to SKILL_THRESHOLDS in Round 2.
- U5: app/i18n/fi.ts and en.ts for every UI string. Finnish is the default; a fi/en toggle in the header is kept
  in localStorage. Model feedback text is not translated.
- U6: align the header and page widths. Escape the text in LatexText's KaTeX error fallback before it goes into
  innerHTML. Dark mode is optional; skip it if time is short.

Check your work with Playwright screenshots (Chromium is installed) of #/answers, #/answers/<id>, #/skills and the
error state (server stopped), using the fixture data copied to data/revisions.json temporarily (don't commit it).

Before finishing: npm run verify, npm run lane:check -- app. Push and open a PR into main titled "[app] Round 1:
routing, states, filters, skills page, Finnish UI". Attach before/after screenshots to the PR, and list the
user-facing changes under "README changes:".
~~~

## Round 1: extension

~~~text
You are the extension-lane agent for YO Grader, Round 1. Lane: extension. You may edit only files under extension/.

Read first: CLAUDE.md, extension/CLAUDE.md, extension/README.md, and in docs/plan/IMPROVEMENTS.md items E1–E3, X1
and X3.

Rules: edit nothing outside extension/, and add no dependencies. The extension only reads Valkolakki: never call
Valkolakki's API or change answers. Keep the request body sent to /api/grade-answer and ALLOWED_API_PATH unchanged;
the contract is frozen this round. Don't bump the manifest version (infra does that).

Do:
- E1: listen to chrome.storage.onChanged (add the typing to chrome.d.ts). On a language change, update the
  settings and call setLanguage on every open panel. A panel's text and labels switch without a reload.
- E2: a Cancel button while grading stops polling and returns the panel to idle with a note (fi/en) that the
  server may still finish and save the grade.
- E3: before sending, downscale pasted screenshots in the content script: long side at most 1600 px, re-encoded
  as WebP (or JPEG if WebP isn't available), quality lowered until each is under about 1.5 MB. Use
  createImageBitmap + OffscreenCanvas. Put the size and quality decision in a pure function with node tests.
- X1: panel sections use <details>/<summary> inside the shadow DOM. Criteria are open by default; the rest are
  collapsed. Keyboard accessible.
- X3: icons at 16, 32, 48 and 128 px. A simple "YO" mark is fine; you may render it to PNG with Playwright.
  Reference them in manifest.json, and copy them in extension/build.mjs. The Options page shows its labels in
  the selected language (fi/en).

Before finishing: npm run verify (it includes npm run test:extension), npm run lane:check -- extension. Load
extension/dist in Chromium with Playwright if you can, and screenshot the panel on a test fixture page. Push and
open a PR into main titled "[extension] Round 1: live language, cancel, smaller images, collapsible panel, icons".
~~~

---

## Between rounds: contract

~~~text
You are the between-rounds agent for YO Grader. Lanes: infra and contract. You may edit only shared/contract/,
tools/, .github/, docs/ and files at the repo root (package.json, package-lock.json, README.md, .env.example …).

Read first: CLAUDE.md, shared/contract/CLAUDE.md, docs/plan/IMPROVEMENTS.md Part D (T1–T10), and the descriptions
of the merged Round 1 PRs (gh api "repos/f-e-s-h/YO-grader/pulls?state=closed&per_page=100"; use those merged after
Round 0), especially their "Needs:" and "README changes:" sections.

Do:
1. Contract, additive only: new optional fields and new types, no renames or removals.
   - T1: submission?: { answerText; questionText; hvpText; hvpVersion?; imageCount } on RevisionGradingResult.
   - T2: attempts?: { createdAt; totalScore; maxScore }[] (earlier attempts, oldest first).
   - T3: grader?: { provider: 'DeepSeek' | 'Gemini'; model; durationMs }.
   - T4: ERROR_CLASSES as a readonly const array with ErrorClass as its type. Use the prompt's current list
     (None, calculation_error, conceptual_error, notation_error, missing_justification, incomplete,
     precision_error, units_error) plus reasoning_error and other.
   - T5: the response type for GET /api/revisions/by-task?examKey=&questionId= → { success: true; revision } or
     404 { success: false; error }.
   - T7: SkillTrend and ProgressPoint types (date, percentage, rolling average).
   - T9: ExportFile { version: 1; exportedAt; revisions }.
   - T10: HealthResponse { status: 'ok'; version; providers: { deepseek: boolean; gemini: boolean } }. Never key
     values.
   Add a short shared/contract/CHANGELOG.md entry.
2. Infra:
   - Apply the Round 1 "Needs:" items: add EXTENSION_ID to .env.example with a comment, and add an "eval"
     script → tsx prompts/eval/run.ts.
   - Fold the "README changes:" into README.md.
   - Add tools/setup.mjs and an "npm run setup" script (T10's infra half): check the Node version (20+), copy
     .env.example to .env if .env is missing, run the extension build, and print the next steps. It must work on
     Windows PowerShell and macOS.
   - Bump package.json to 0.2.0 and the "version" in extension/manifest.json to 0.2.0. The manifest is the one
     extension/ file in the infra lane, and only for the version.
3. Check that nothing in app/, server/, prompts/, extension/ or shared/domain/ changed, apart from the manifest
   version.

Before finishing: npm run verify, npm run lane:check -- infra,contract. Push and open a PR into main titled "[infra,contract] Between rounds: contract for T1–T10,
setup script, README".
~~~

---

## Round 2: server

~~~text
You are the server-lane agent for YO Grader, Round 2. Lane: server. You may edit only files under server/.

Read first: CLAUDE.md, server/CLAUDE.md, the T-items in docs/plan/IMPROVEMENTS.md Part D, and
shared/contract/CHANGELOG.md. The contract is frozen again for this round: implement it, don't change it.

Do, with tests:
- T1: save submission { answerText, questionText, hvpText, hvpVersion, imageCount } with every new grade. Never
  store images.
- T2: when a Valkolakki grade replaces an earlier grade for the same task, carry the earlier grade's
  { createdAt, totalScore, maxScore } and its own attempts into the new grade's attempts, oldest first, at most
  20.
- T3: fill grader { provider, model, durationMs } from the attempt that succeeded.
- T4: normalize errorClassification to ErrorClass: 'None' stays, unknown values → 'other'. Apply the same
  normalization when reading old grades.
- T5: GET /api/revisions/by-task?examKey=&questionId= → the newest matching grade, or 404, using the contract
  type.
- T9: GET /api/export → ExportFile (as a download). POST /api/import validates the file, merges by id (an
  existing id is kept unless the import is newer), and returns counts.
- T10: GET /api/health returns HealthResponse, with providers set from which keys exist and the version from
  package.json.
- L6 follow-up: if EXTENSION_ID is set, also log at startup that only that extension may connect.

Before finishing: npm run verify, npm run lane:check -- server; curl each new route. Push and open a PR titled
"[server] Round 2: submission, attempts, grader, by-task, export/import, health".
~~~

## Round 2: prompts

~~~text
You are the prompts-lane agent for YO Grader, Round 2. Lane: prompts. You may edit only files under prompts/.

Read first: CLAUDE.md, prompts/CLAUDE.md, prompts/eval/README.md, item T4 in docs/plan/IMPROVEMENTS.md, and
ERROR_CLASSES in shared/contract.

Do:
- T4: the output schema's errorClassification lists ERROR_CLASSES, filled in by loader.ts from the contract const
  (import it; don't copy the list). The subject rules' longer error lists stay as descriptive guidance, but tell
  the model which ErrorClass to put in the field. Update the snapshots on purpose.
- Run the eval set (npm run eval) against main before and after your change if an API key is available, and put
  both MAE tables in the PR. If no key is available, say so in the PR.
- Optional, if time allows: tighten wording where the eval shows systematic over- or under-scoring, one change at
  a time, each measured.

Before finishing: npm run verify, npm run lane:check -- prompts. Push and open a PR titled "[prompts] Round 2: error
classes from the contract, eval results".
~~~

## Round 2: domain

~~~text
You are the domain-lane agent for YO Grader, Round 2. Lane: domain. You may edit only files under shared/domain/.

Read first: CLAUDE.md, shared/domain/CLAUDE.md, the T-items in docs/plan/IMPROVEMENTS.md Part D, and
shared/contract/CHANGELOG.md. As in Round 1: add new exports, don't change existing ones.

Do, with tests:
- T7: progressSeries(grades, subject | 'all') → ProgressPoint[] (one point per graded task by date, plus a
  rolling average over the last 5). computeSkillTrends(grades, subject | 'all') → SkillTrend[] (each skill's
  direction: up, down or flat, comparing the last 30 days with the 30 before; flat when evidence is thin).
- T4: errorClassLabel(code, language: 'fi' | 'en') with Finnish and English labels for every ErrorClass;
  unknown → the "other" label.
- T2: attemptHistory(revision) → every attempt including the current one, oldest first, for the app's display.
- Check that computeSkillStatistics still counts each task once, using the latest grade only.

Before finishing: npm run verify, npm run lane:check -- domain. Push and open a PR titled "[domain] Round 2: progress
series, skill trends, error labels, attempt history". Describe each new export under "Notes for other lanes".
~~~

## Round 2: app

~~~text
You are the app-lane agent for YO Grader, Round 2. Lane: app. You may edit only files under app/.

Read first: CLAUDE.md, app/CLAUDE.md, the T-items in docs/plan/IMPROVEMENTS.md Part D, shared/contract/CHANGELOG.md,
and the domain exports on main (SKILL_THRESHOLDS, classifySkill, parseRichText). progressSeries,
computeSkillTrends, errorClassLabel and attemptHistory are being written in parallel this round, so don't import
them. Write small local versions behind the same names in app/lib/pending-domain.ts with a TODO to switch after
merge, or show a placeholder.

Do:
- T1: in GradeDetail, add collapsible "Your answer", "Task" and "HVP" sections when submission exists. Older
  grades without it show nothing extra.
- T2: when attempts exists, show "Attempt N" and the score history (e.g. 4 → 7 → 9 p) with a small SVG
  sparkline.
- T3: a small badge with the provider and model in GradeDetail.
- T4: show error types as human labels (fi/en).
- T6: LatexText renders parseRichText output (bold, italics, lists, math).
- T7: on Skills, a per-subject progress chart (hand-written SVG, no chart library) and trend arrows per skill.
- T9: Export and Import buttons on Answers (Import shows a summary of the counts).
- T10: a #/setup "Setup check" page: server version, which providers have keys (yes/no only), and how to connect
  the extension. Link to it from the header or the empty state.
- Switch the Skills page to SKILL_THRESHOLDS / classifySkill (the Round 1 TODO).

Verify with Playwright screenshots against fixture data that includes submission, attempts and grader (local and
uncommitted). Before finishing: npm run verify, npm run lane:check -- app. Push and open a PR titled "[app] Round 2:
your answer, attempts, rich text, progress, export/import, setup check", with screenshots.
~~~

## Round 2: extension

~~~text
You are the extension-lane agent for YO Grader, Round 2. Lane: extension. You may edit only files under extension/.

Read first: CLAUDE.md, extension/CLAUDE.md, the T-items in docs/plan/IMPROVEMENTS.md Part D (T3, T5, T6, T8, T10)
and L6, and shared/contract/CHANGELOG.md.

Do:
- T5: when the session cache has no grade for the open task, ask GET /api/revisions/by-task through the
  background worker (add that exact path to ALLOWED_API_PATH) and show the result, marked stale if the answer
  changed.
- T6: the panel's richText uses parseRichText from @domain (bold, italics, lists, math), still built with DOM
  APIs, never innerHTML for text.
- T8: an "Avaa YO Graderissa ↗" / "Open in YO Grader ↗" link in the result panel to
  <serverUrl>/#/answers/<revision.id>, opened in a new tab.
- T3: a footer line in the panel with the model that graded, when revision.grader exists.
- T10: the Options page's "Testaa yhteys" shows the server version and which providers have keys, from
  HealthResponse.
- L6: pin the extension ID. Add a manifest "key" (generate an RSA key pair, put the base64 public key in the
  manifest, and don't commit the private key). Document the resulting ID in extension/README.md and tell the user
  to put it in .env as EXTENSION_ID.

Before finishing: npm run verify (including test:extension), npm run lane:check -- extension. Push and open a PR
titled "[extension] Round 2: restore from server, rich text, open in app, model, health, pinned ID".
~~~

---

## Round 3: server

~~~text
You are the server-lane agent for YO Grader, Round 3. Lane: server. You may edit only files under server/.

Read first: CLAUDE.md, server/CLAUDE.md, and docs/plan/IMPROVEMENTS.md Part E: L9–L12 in E.1, and T25, L19, L20 in
E.2. The contract is frozen; this round adds nothing to it. Keep server/update/ working for the copies already
installed (exit codes 75 and 98, the { type: 'ready' } message). Gemini is benched (T25): don't add Gemini features.

Do, with a test for each fix that fails without it. Never call a real AI API in a test:
- L9: no English filler in a Finnish grade (toGradingResult's defaults follow params.language, or stay empty).
- L10: allocated criteria points that don't add up to maxScore lower confidence to at most Medium, with a fi/en
  note. Don't rescale the points.
- L11: with EXTENSION_ID empty, accept only the pinned ID oogelnpgkehpmjjmddlbbibeknfimnoh; EXTENSION_ID="*"
  accepts any extension. Update the startup log line. Put the .env.example and README wording under
  "README changes:".
- L12: remote sync grades go through the import check (move revisionProblem out of routes/parseExportFile.ts);
  skipped ones are named in SyncStatus.warnings.
- T25: the no-key messages name DEEPSEEK_API_KEY only; describeGradingSetup and the startup log call Gemini
  "benched". The cascade still uses Gemini when GEMINI_API_KEY is set (test it), and /api/health is unchanged.
- L19: use toErrorClass from @domain/errorClasses and delete grading/errorClass.ts (move its tests); storage.ts and
  sync/merge.ts build grade keys with valkolakkiTaskKey from @domain/attempts. Test that a regrade still folds into
  attempts and that a deleted task stays deleted. Leave the skill-tag code alone this round.
- L20: delete storage.ts's module-level default store and its getRevisions, saveRevision and deleteRevision exports.
Don't do the guesses in E.3 (L14, L15, L17) unless the server log shows the problem; say in the PR if you saw it.

Before finishing: npm run verify, npm run lane:check -- server; start the server without GEMINI_API_KEY and check
the startup log. Push and open a PR titled "[server] Round 3: grade checks, pinned extension, safe sync merge,
Gemini benched".
~~~

## Round 3: domain

~~~text
You are the domain-lane agent for YO Grader, Round 3. Lane: domain. You may edit only files under shared/domain/.

Read first: CLAUDE.md, shared/domain/CLAUDE.md, and docs/plan/IMPROVEMENTS.md Part E: S7 and S10 in E.1, S12 and
L19 in E.2. Add new exports; don't change an existing export's signature.

Do, with tests:
- S7 first: parseLatexSegments must not cut \int, \leq, \infty, \left, \cdots (the table in S7 is the test): a
  macro name must not be followed by a letter, and the missing macros are added.
- S10: skillLabel(key, 'fi' | 'en') from one table per language, covering every key in SKILLS_BY_SUBJECT (a test
  checks it). SKILL_LABELS stays for older callers.
- S12: delete subjectLabel and gradeTitle and their test lines (check with grep that nothing else uses them);
  resolveTaskSkills keeps the weakest performance of a repeated tag, as server/grading/toGradingResult.ts does
  (read it; don't edit it).

Before finishing: npm run verify, npm run lane:check -- domain. Push and open a PR titled "[domain] Round 3: LaTeX
fix, skill labels in Finnish and English, unused helpers removed". Describe skillLabel and the resolveTaskSkills
change under "Notes for other lanes".
~~~

## Round 3: app

~~~text
You are the app-lane agent for YO Grader, Round 3. Lane: app. You may edit only files under app/.

Read first: CLAUDE.md, app/CLAUDE.md, and docs/plan/IMPROVEMENTS.md Part E: U7 in E.1 and T25 in E.2. Don't import
this round's new domain exports; S10's labels are done after this round.

Do:
- U7: the Skills page's counts ("Arvioidut vastaukset", "Laskettu N vastauksesta") follow the subject filter.
- T25: Setup shows DeepSeek as the provider. The Gemini row and the "Gemini on varalla" / backup note appear only
  when /api/health says providers.gemini is true. The no-key text names DEEPSEEK_API_KEY only (fi and en).

Verify with Playwright screenshots against local fixture data (uncommitted), with providers.gemini both true and
false. Before finishing: npm run verify, npm run lane:check -- app. Push and open a PR titled "[app] Round 3: Skills
counts follow the filter, DeepSeek-only Setup", with screenshots.
~~~

## Round 3: extension

~~~text
You are the extension-lane agent for YO Grader, Round 3. Lane: extension. You may edit only files under
extension/, and not the version in manifest.json.

Read first: CLAUDE.md, extension/CLAUDE.md, and docs/plan/IMPROVEMENTS.md Part E: E4 and X4 in E.1, T25 in E.2. The
/api/grade-answer request body is the frozen contract.

Do, with tests (Playwright for the panel, node tests for pure helpers):
- E4: loadImages reports skipped screenshots; the panel says how many were left out ("1 kuva jäi pois"), and
  isStale compares with what was sent.
- X4: remember installKind from the last /api/health in chrome.storage.local; the "server not responding" texts in
  the panel and Options show the step for that install (Start YO Grader.bat, or npm run dev), or both when unknown.
- T25: the Options page lists DeepSeek; the Gemini line appears only when providers.gemini is true, and the no-key
  text names DEEPSEEK_API_KEY only.

Before finishing: npm run verify (including test:extension), npm run lane:check -- extension. Push and open a PR
titled "[extension] Round 3: skipped screenshots reported, the right start hint, DeepSeek-only Options".
~~~

## Round 3: prompts (optional)

**Replaced:** PT4 is in Round 4, and PT7 and PT5 wait for graded answers. The design of PT7 is in `IMPROVEMENTS.md` E.3.

Run this one only if you want to work on grading quality. Nothing in it fixes a confirmed bug, and every change after
PT7 needs an API key and eval runs to show it helps.

~~~text
You are the prompts-lane agent for YO Grader, Round 3. Lane: prompts. You may edit only files under prompts/.

Read first: CLAUDE.md, prompts/CLAUDE.md, prompts/eval/README.md, docs/plan/IMPROVEMENTS.md Part E.3 (PT7, PT4,
PT5), and extension/src/extract.ts (what the answer text looks like; read only).

Do, one change per commit:
- PT7 first: signed bias per subject, --repeat N with each case's spread, --out and --baseline. Tests for the new
  parsing and the report. Real cases stay in cases.local/.
- PT4: explain [kuva N], the [2.1] labels and (tyhjä) in common-input.md.
- PT5: reorder output-schema.md so the checklist comes before the score, and the skills and error type last.
Run npm run eval -- --repeat 3 before and after PT4 and PT5, save both runs with --out and compare them with
--baseline. Keep a change only if the error or the spread doesn't get worse, and put the tables in the PR. Without
an API key, do PT7 only. Update the snapshots on purpose (UPDATE_SNAPSHOTS=1 npm test).

Before finishing: npm run verify, npm run lane:check -- prompts. Push and open a PR titled "[prompts] Round 3: eval
shows bias and consistency" (add the PT4/PT5 summary if they were kept).
~~~

---

## After Round 3: app

~~~text
You are the app-lane agent for YO Grader, after Round 3. Lane: app. You may edit only files under app/.

Read first: CLAUDE.md, app/CLAUDE.md, docs/plan/IMPROVEMENTS.md Part E (S10), and skillLabel in
shared/domain/skills (merged in Round 3).

Do: skill names from skillLabel in the UI language, on the Skills page (app/components/SkillsView.tsx) and the grade
page (app/components/GradeDetail.tsx). Remove any app-side label table this makes unused.

Verify with Playwright screenshots in Finnish and English against local fixture data. Before finishing: npm run
verify, npm run lane:check -- app. Push and open a PR titled "[app] After Round 3: skill names in the UI language",
with screenshots.
~~~

## After Round 3: server

~~~text
You are the server-lane agent for YO Grader, after Round 3. Lane: server. You may edit only files under server/.

Read first: CLAUDE.md, server/CLAUDE.md, docs/plan/IMPROVEMENTS.md Part E (L19), and resolveTaskSkills in
shared/domain/skills (changed in Round 3 to keep the weakest performance of a repeated tag).

Do:
- toGradingResult builds a task's skills with resolveTaskSkills (fallback: the score-based performance) instead of
  its own loop. The existing tests pass unchanged.
- storage.ts's normalizeRevisions: switch to resolveTaskSkills only if no saved grade loses a skill. Today a tag that
  can't be mapped is kept as it is, and resolveTaskSkills drops it. Check on fixture data and on a real export if the
  user gives you one; if tags would be lost, leave storage as it is and say so in the PR.

Before finishing: npm run verify, npm run lane:check -- server. Push and open a PR titled "[server] After Round 3:
one skill-tag rule".
~~~

---

## Round 4: dark mode

This prompt is complete by itself: it works also when the plan isn't merged yet.

~~~text
You are the dark mode agent for YO Grader, Round 4. Lanes: app and extension. You may edit only files under app/ and
extension/, and not the version in extension/manifest.json. Work on a fresh branch from main.

Read first: CLAUDE.md, app/CLAUDE.md, extension/CLAUDE.md.

Goal: a dark theme in the app (U9), and a Valkolakki panel that follows Valkolakki's own dark mode (X6). The light theme
stays exactly as it is now. Don't change layout, texts or behavior otherwise.

Dark values, the same in both places. In brackets the contrast on paper; text needs at least 4.5 : 1:
  paper #17171a (the page and cards; white in the light theme)    tint #232327    line #37373d
  ink #f2f2f4 (16.0)    ink-2 #cbccd2 (11.2)    muted #a5a7af (7.5)    faint #7f818a (4.6)
  accent #b8500f and accent-hover #9a430c, unchanged, with white text
faint on tint is only 4.0, so text there uses muted.

1. App (U9), its own commit:
   - A three-way choice next to FI / EN: system (the default), light, dark. Remember it in localStorage the way
     app/lib/motion.ts and app/hooks/useMotion.tsx do, and follow the system live while "system" is chosen. Labels in fi
     and en. It must work by keyboard, tell a screen reader which one is chosen, and fit on a phone-wide window.
   - Set the theme on <html> before the first paint (a small script in app/index.html), so a dark page never flashes
     white. It must also work when localStorage is blocked. Set color-scheme, so scrollbars and form fields follow.
   - app/index.css: give the tokens dark values and add the token paper. Replace every bg-white, bg-white/95 and #ffffff
     that means "the page". Text on an ink fill becomes paper; text on the accent stays white. Also check black hovers
     (bg-black) and the hard-coded colours in ProgressChart.tsx.
2. Extension (X6), its own commit:
   - No new setting. Valkolakki's CSS sets the page's color-scheme from --color-scheme. In extension/src/panel.ts add
     color-scheme: inherit after all: initial on :host (without it the panel stays light), and make each colour in C and
     each literal in STYLES light-dark(<light>, <dark>), with the plain light value first as a fallback for Chrome
     before 123.
   - extension/options.html follows the system with the same values.

Tests: the theme choice (stored, system, blocked storage). Playwright: the panel is light on a light page and dark on a
page with --color-scheme: dark on <html>, also when that changes while the panel is open.

Look at every app page and the panel with Playwright in both themes, against local fixture data (uncommitted): charts,
point blocks and their waiting wave, KaTeX formulas, the dot pattern, toasts, the update bar, the error page and the
Report a problem dialog. Compare the light screenshots with main: nothing may change except the new control.

Before finishing: npm run verify, npm run lane:check -- app,extension. Push and open a PR titled "[app,extension]
Round 4: dark mode in the app and the Valkolakki panel", with light and dark screenshots. Say in it whether you could
check the panel on the real Valkolakki with its dark theme on; if not, ask the user to try it before merging.
~~~

## Round 4: the rest

~~~text
You are the agent for the rest of YO Grader's Round 4. Lanes: prompts, app, extension and infra. Work on a fresh branch
from main, not on the dark mode branch.

Read first: CLAUDE.md, the CLAUDE.md of each lane, and in docs/plan/IMPROVEMENTS.md E.1 "Prompts, checked against YTL's
scoring instructions" (PT8, PT6, PT4) and U10 (Status after Round 3).

First, only under prompts/, one item per commit. Read extension/src/extract.ts and images.ts (what the answer text and
images look like), and the general rules at the start of YTL's instructions for 2026-03-18_M, 2024-09-26_M,
2026-03-20_KE and 2026-03-25_FY (the address is in the plan). If you can't open them, work from the plan and say so.
- PT8: YTL's scoring words, follow-through, precision and standard deductions in subjects/math-common.md; the one-word
  physics fix. Remove or change any general sentence that contradicts them.
- PT6: the follow-through rule and the rest of YTL's general rules in subjects/chemistry.md.
- PT4: the markers in common-input.md, and the note about missing images in buildTypedAnswerUserPrompt, with a test.
Write in English like the rest of the prompts, keep the Finnish scoring words as YTL writes them, and add nothing that
isn't in YTL's text. The task's own HVP always comes first. Don't reorder output-schema.md (PT5 waits for PT7) and
don't touch eval/. Update the snapshots on purpose (UPDATE_SNAPSHOTS=1 npm test).

Then, only when the dark mode PR is merged and main is merged into your branch:
- U10: remove the EXTENSION_ID tip from Setup (keep the "test the connection" sentence). The server-down, first-steps and
  extension-install texts fit the install: remember installKind from the last /api/health in the browser, and show Start
  YO Grader.bat for a portable copy, npm run dev for a git checkout, both when unknown. Fix extension/README.md. Tests
  for the start hint of each install kind.
- README.md: dark mode, and anything U10 changed.

Before finishing: npm run verify, npm run lane:check -- prompts,app,extension,infra. Push and open a PR titled
"[prompts,app,extension,infra] Round 4: grading follows YTL's own scoring rules", with a table of each new prompt rule
and the YTL sentence it comes from.
~~~
