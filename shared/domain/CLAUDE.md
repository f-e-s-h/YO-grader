# Lane `domain`: shared pure logic

Read the root `CLAUDE.md` first (lanes, rules, PR format).

**Owns:** everything under `shared/domain/`. The app, the server, the prompts and the extension all import it as
`@domain/...`.

**Key files**

- `skills/index.ts`: `SUBJECTS`, `SKILLS_BY_SUBJECT`, `canonicalizeSkill`, `resolveTaskSkills`, `inferSkillFromText`,
  `inferTaskSkill`, `performanceFromScore`, `normalizeSkillKey`.
- `skills/math.ts`, `skills/physics.ts`, `skills/chemistry.ts`: each subject's skill keys, synonyms and patterns.
  `skills/labels.ts`: `skillLabel(key, 'fi' | 'en')` from one table per language, and `SKILL_LABELS` built from them
  for older callers. `skills/wordPatterns.ts`: `wordStart()`, the word-start prefix matcher for inference patterns.
- `skillStats.ts`: `computeSkillStatistics`, `SKILL_THRESHOLDS`, `classifySkill`, `isSkillMastered`, the per-skill
  score and recency weight. `grades.ts`: `groupByExam`, `formatPoints`, criterion symbols.
- `attempts.ts`: `attemptHistory`, `attemptSummary`, `latestGradePerTask` (T2; Skills and progress count each task
  once). `progress.ts`: `progressSeries`, `subjectProgress`, `computeSkillTrends`, `TREND_RULE` (T7).
  `errorClasses.ts`: `errorClassLabel`, `toErrorClass`, `ERROR_CLASS_LABELS` (T4). `debugInfo.ts`:
  `formatDebugInfo` (the Report a problem / Copy debug info text) and `modelMaxScore`.
- `correction.ts` (T13): never show or count `totalScore` directly: use `effectiveScore`, or a list from
  `latestGradePerTask` / `newestGrades`, which already apply the correction. `costs.ts`: T16.
- A task's date for skills, progress and spacing is `answeredAt(grade)` (`attempts.ts`), not `createdAt`: grading the same
  answer again isn't practice (T22).
- `examBoundaries.ts` (T20): copied from YTL's pages. Add one row per subject after each sitting (twice a year), never a
  guessed one. `lostPoints.ts` (S8): lost points per error type. `skillFreshness` in `skillStats.ts` (S11).
- `version.ts`: `parseVersion`, `compareVersions`, `isNewerVersion`, `updateKind` (T11 self-update: fix vs feature).
- `installKind.ts`: `startCommand`, `asInstallKind` (X4, U10: the start step of a portable copy or a git checkout).
- `pointBlocks.ts`: a score as point blocks (one square per point; full, half or empty), grouped by HVP criterion
  when the criteria add up (`pointBlockLayout`, `gradePointBlocks`, `criterionBlocks`; at most `POINT_BLOCK_LIMIT`).
  The app and the extension panel draw them.
- `practiceQueue.ts`: `practiceQueue(grades)`, the app's home page: one list of what to practise next (retry,
  check a low-confidence grade, weak skill), most needed first, by `PRACTICE_RULE`; `masteredTasks`, `newestGrades`.
  `practiceSchedule(grades, now)` sets apart the retries that still rest (S9: 1, 3, 7, 21 local days).
- `dailySheet.ts`: `dailySheet(grades, { now, index, keep })`, today's tasks (S13), new ones from the task index first (T28). A grade made today never
  changes the choice; its rules are in the file's header.
- `palettes.ts`: `paletteFor(colour, background)`, the colours of the app and the extension panel (orange, blue or any
  hue; light, tinted or black), `paletteVars`, and the `SharedLook` the app hands to the extension. `oklch.ts`:
  colour conversion and contrast. A changed colour must keep `palettes.test.ts` (contrast at every hue) passing.
- `latexSegments.ts`: `parseLatexSegments`. `richText.ts`: `parseRichText` and its tree types.
- `skills.test.ts` + `__snapshots__/skills.txt`: phrase → skill table. `__fixtures__/sample-revisions.json`: a saved
  grade for tests.

**Conventions**

- Pure TypeScript: no Node APIs (`fs`, `path`, `process`) and no DOM APIs. The code runs in the browser, in the
  extension and in Node.
- During a round, add new exports instead of changing existing ones (other lanes compile against today's
  signatures). Note new exports under "Notes for other lanes".
- Types come from `@contract/types`; inside the lane use relative imports.
- Inference patterns: never `\b` around Finnish stems (ä/ö are not word characters to it); use `wordStart()`, and add
  a negative test when a stem is short or common.
- `canonicalizeSkill(raw, subject)` must only return keys of `SKILLS_BY_SUBJECT[subject]` (or null); a test checks it.
- The skills snapshot changes only on purpose (`UPDATE_SNAPSHOTS=1 npm test`); list every changed row in the PR.
- Pure means no clock too: functions that need "now" take it as an optional argument and default to the newest
  grade (`computeSkillTrends`, `recencyWeight`).
- Tests: `shared/domain/**/*.test.ts`, one file per module, run by `npm test`. Use `__fixtures__/`, never `data/`.

**Must not touch:** `shared/contract/`, `app/`, `server/`, `prompts/`, `extension/`, root files.
