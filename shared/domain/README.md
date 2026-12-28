# shared/domain: pure logic shared by every part

Framework-free TypeScript used by the app, the server, the prompt loader and the extension. Import it as
`@domain/<file>` (for example `@domain/skills`, `@domain/grades`).

## Modules

| Module             | Exports                                                                                                   |
| ------------------ | --------------------------------------------------------------------------------------------------------- |
| `skills/`          | Skill keys per subject (`MATH_SKILLS`, `PHYSICS_SKILLS`, `CHEMISTRY_SKILLS`, `SKILLS_BY_SUBJECT`, `SUBJECTS`), `skillLabel(key, 'fi' \| 'en')` (S10), `SKILL_LABELS` ("English (Finnish)", for older callers), `normalizeSkillKey`, `canonicalizeSkill`, `resolveTaskSkills`, `inferSkillFromText`, `inferTaskSkill`, `performanceFromScore` |
| `skillStats.ts`    | `computeSkillStatistics(grades, subject)`, `calculateConfidence`, `SKILL_THRESHOLDS`, `classifySkill`, `isSkillMastered`, `skillScoreForTask`, `recencyWeight`, `SKILL_RECENCY_HALF_LIFE_DAYS` |
| `grades.ts`        | `groupByExam`, `formatPoints`, `valkolakkiExamUrl`, `criterionStatus`, `CRITERION_SYMBOL` |
| `correction.ts` | `effectiveScore(grade)`, `effectiveGrade(grade)`, `isCorrected(grade)`: the score that counts after a correction (T13) |
| `examBoundaries.ts` | YTL's grade boundaries per subject and sitting, `averageBoundaries`, `projectExam`, `examSubjectOf`, `nextSeason` (T20) |
| `lostPoints.ts` | `pointsLostByErrorClass(grades, subject, since?)` (S8) |
| `costs.ts` | `costSummary(grades, { since })`, `formatCost(costUsd, locale)` (T16) |
| `attempts.ts`      | `attemptHistory(revision)`, `attemptSummary(revision)`, `answeredAt(revision)` (T22), `latestGradePerTask(grades)`, `valkolakkiTaskKey` (T2) |
| `progress.ts`      | `progressSeries(grades, subject)`, `subjectProgress(grades)`, `computeSkillTrends(grades, subject, now?)`, `PROGRESS_ROLLING_WINDOW`, `TREND_RULE`, type `SkillTrendDetail` (T7) |
| `errorClasses.ts`  | `errorClassLabel(code, 'fi' \| 'en')`, `toErrorClass(code)`, `ERROR_CLASS_LABELS`, type `LabelLanguage` (T4) |
| `version.ts`       | `parseVersion`, `compareVersions`, `isNewerVersion`, `updateKind(current, latest)` → `'fix'` \| `'feature'` \| `'none'` (T11 self-update) |
| `installKind.ts`   | `startCommand(kind, 'fi' \| 'en')`, `START_COMMAND`, `asInstallKind(value)`: how a portable copy or a git checkout is started (X4, U10) |
| `latexSegments.ts` | `parseLatexSegments(text)` → text / inline-math / display-math segments                                   |
| `richText.ts`      | `parseRichText(text)` → `RichBlock[]` (markdown + math), types `RichBlock`, `RichInline`, `RichListItem`    |
| `pointBlocks.ts`   | `pointBlocks(earned, max)`, `criterionBlocks(item)`, `pointBlockLayout(earned, max, criteria?)`, `gradePointBlocks(grade)`, `blockValue`, `POINT_BLOCK_LIMIT`, types `PointBlock`, `PointBlockGroup`, `PointBlockLayout`: a score as one square per point (full / half / empty), grouped by criterion when the criteria's whole-point allocations add up to the total; `null` past 20 points |
| `palettes.ts`      | The app's and the panel's colours. `paletteFor({ accent: 'orange' \| 'blue' \| 'own', hue }, 'light' \| 'tinted' \| 'black')` → `Palette`, `paletteVars(palette)` → `--color-*` CSS variables. Orange and blue are hand-made; `own` is generated for any hue on the same lightness steps, and the test checks the contrast of all of them (WCAG AA). `SharedLook`, `parseSharedLook`, `SHARED_LOOK_ATTRIBUTE`: what the app tells the extension |
| `oklch.ts`         | `oklchHex(lightness, chroma, hue)`, `luminance(hex)`, `contrast(a, b)` |
| `practiceQueue.ts` | `practiceQueue(grades)` → `PracticeItem[]` (`retry` under 70 %, `check` for a low-confidence grade, `skill` for a skill averaging under 65 % over 2+ grades, which absorbs the retries it explains), most needed first; `PRACTICE_RULE`, `masteredTasks(grades)` (90 % or more), `newestGrades(grades)`. Spacing (S9): `practiceSchedule(grades, now)` → `{ due, waiting, nextDueAt }`, `retryDueAt(grade)`, `retryIntervalDays(attempts)`, `RETRY_INTERVAL_DAYS` (1, 3, 7, 21), `dayStart(ms, days)` |
| `dailySheet.ts`    | `dailySheet(grades, { now, budgetPoints, index, keep })` → `DailySheetItem[]`: today's tasks (S13), done before or, from the task index, never done (T28; `grade` is then missing), at most `DAILY_SHEET_POINTS` (the first always fits), weakest due skill first (`SKILL_DUE_DAYS`), skills and subjects mixed. Chosen from the grades made before today; `keep` holds the keys chosen earlier in the day. `sheetMinutes(points)` |

### Skills

Each subject has its own file in `skills/`: its keys, synonym table and matching patterns. `skills/labels.ts` has the
labels, one table per language. `skills/index.ts` combines them.

`canonicalizeSkill(phrase, subject?)` maps a model's free-text tag to a key. With a subject it only ever returns one of
`SKILLS_BY_SUBJECT[subject]`, or `null`: a physics "differential equations" is `null`, not the math `calculus`.
Chemistry only looks at chemistry patterns. Math and physics check the subject's exact keys, its synonyms, the other
subject's synonyms, then the subject's partial patterns before the other subject's, and take the first candidate that
belongs to the subject. Without a subject any known key is accepted. `resolveTaskSkills(tags, task, subject,
fallbackPerformance)` canonicalizes a task's tags, drops nulls, keeps a repeated skill once with its
weakest performance, and infers one skill when none is left.

`inferSkillFromText(text, subject)` picks one skill for an untagged task from its text. The math and physics patterns
(`MATH_INFERENCE_PATTERNS`, `PHYSICS_INFERENCE_PATTERNS`) are built with `wordStart()` in `skills/wordPatterns.ts`:
every stem must start a word (after the start of the text or any non-letter, such as a space, `_`, `-` or `**`) and
matches as a prefix, so inflected Finnish words match ("integraalin" → calculus). `\b` is not used because JavaScript
does not count ä/ö as word characters. Stems are chosen so common words don't match ("todennäköisyy", not
"todennäköisesti"; "sini" but not "sininen"); `$w` marks an alternative that must also end the word ("current", not
"currently").

`experimental_methods` and `data_analysis` are shared by physics and chemistry, with the same labels.
Statistics are always keyed by (subject, skill).

### Skill statistics

`computeSkillStatistics(grades, subject)` gives one row per skill of the subject. For every task tagged with the skill:

```
score_i  = skillScoreForTask(task percentage, the skill's tag)
           strong: max(p, 80) · adequate: p clamped to 40–80 · weak: min(p, 40) · no tag: p
weight_i = 0.5 ^ ((newest task date − date_i) / 60 days)        (recencyWeight)
averagePerformance = round(Σ weight_i · score_i / Σ weight_i)
```

`observations` is the raw number of tasks. `statusType = classifySkill(averagePerformance, observations)` with
`SKILL_THRESHOLDS = { minEvidence: 3, weakBelow: 65, masteredFrom: 70 }`: fewer than 3 tasks is
`insufficient_evidence`, else below 65 % is `weak_performance`, else `solid_performance`. `isSkillMastered` adds the
70 % bar for the "mastered" count. Each evidence item keeps the task's own percentage; its `notes` is the
`pointsLostExplanation` when the task lost points, else `whatIsCorrect`.

Each task counts once, with its latest grade: a grade's `attempts` are never counted, and of several saved grades of
the same Valkolakki task (same `examKey` and first `taskId`, the server's regrade rule) only the newest counts
(`latestGradePerTask`). The server already replaces a regraded task, but merged backups (T9) can hold both.

### Attempts (T2)

`attemptHistory(revision)` is every attempt at the task, oldest first: `revision.attempts` (malformed entries
skipped, sorted by date) and then the grade itself, always last. `attemptSummary(revision)` is the line for it,
"4 → 7 → 9 p" (Finnish decimal comma).

### Progress and trends (T7)

`progressSeries(grades, subject | 'all')` is one `ProgressPoint` per counted task (the same tasks as the Skills
statistics), oldest first: `percentage` is the task's result, `rollingAverage` the mean of it and up to 4 points
before it (`PROGRESS_ROLLING_WINDOW`), both rounded to 0.1. `subjectProgress(grades)` gives it per subject.

`computeSkillTrends(grades, subject | 'all', now?)` is one `SkillTrendDetail` (a `SkillTrend` plus the window
numbers) per skill of the subject. `points` hold the skill's own score per task (`skillScoreForTask`). The direction
compares the mean in the last 30 days with the 30 days before, ending at `now` (default: the newest graded task in the
filter, so no clock is read):

```
either window empty                                   → insufficient_data (change 0)
either window has < 2 tasks, or |difference| < 10 pp → flat
otherwise                                             → up / down           (TREND_RULE)
```

`change` is the last rolling average minus the first over all `points` (the contract's definition); show `direction`
as the arrow.

### Error classes (T4)

`errorClassLabel(code, 'fi' | 'en')` gives the label of an `ErrorClass` ("Laskuvirhe" / "Calculation error").
`toErrorClass(code)` maps a stored value to an `ErrorClass`, forgiving case, spaces and hyphens; anything else is
`other` ("Muu virhe" / "Other error").

### Rich text

`parseRichText(text)` turns model feedback into blocks: `paragraph` (inlines `text`, `bold`, `italic`, `inline-math`,
`break`), `list` (`ordered`, `start`, `items`, each item holding blocks, so lists nest and display math can sit under an
item) and `display-math`. Math is found first with `parseLatexSegments`, so markdown characters inside math stay math.
`# Heading` lines become bold paragraphs.

`parseLatexSegments` also wraps LaTeX the model wrote without dollar signs: the macros in `SYMBOLS` and
`WITH_ARGUMENTS`, with their sub- and superscripts (`\int_0^1`, `\lim_{x \to 0}`), and `\left( … \right)` as one piece.
A macro name must not be followed by a letter, so `\in` never matches the start of `\int` (S7). Only the macro is
wrapped, not the expression around it: `x \leq 3` is the text "x ", the math `\leq` and the text " 3".

## Tests

- `skills.test.ts` snapshots a table of phrases → `canonicalizeSkill` / `inferSkillFromText` in
  `__snapshots__/skills.txt` (updated in Round 1 for S1 and S2), and asserts the S1/S2 cases and negative cases.
- `skillStats.test.ts`, `grades.test.ts`, `latexSegments.test.ts`, `richText.test.ts`, `attempts.test.ts`,
  `progress.test.ts`, `errorClasses.test.ts`: one file per module.
- `__fixtures__/sample-revisions.json` is a saved grade in the format of `data/revisions.json`.
