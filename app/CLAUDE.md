# Lane `app`: the React app

Read the root `CLAUDE.md` first (lanes, rules, PR format).

**Owns:** everything under `app/`: the Practice, Answers and Skills pages, grade details, navigation, styles and
`index.html`.

**Key files**

- `main.tsx`, `App.tsx`: entry point; App picks the page for the route and holds the load and Undo-delete state.
- `router.ts`: hash routes `#/practice` (the default, `DEFAULT_ROUTE`), `#/answers`, `#/answers/<id>`, `#/skills`,
  `#/setup` (no router library).
- `i18n/fi.ts`, `i18n/en.ts`: every UI string. Finnish is the default. Never hard-code UI text in a component; model
  feedback is never translated.
- The Answers filters are in the address (U8, `useAnswersFilter` in `App.tsx`): the state changes first and the address
  follows. An open grade that a regrade replaced gives way to the new one (`useFollowRegrade`).
- `hooks/useGrades.ts` (loading / error / ready; live through `lib/liveEvents.ts`, T21, connected only while visible), `hooks/usePendingDeletes.ts` (delete with Undo).
- `lib/`: pure helpers with tests (`grades.ts` filters, `skillStatus.ts`, `escapeHtml.ts`, `katexHtml.ts`,
  `chartGeometry.ts`, `backup.ts`, `health.ts`, `trend.ts`, `installKind.ts`: which install this is, for texts that
  say how to start YO Grader or where the extension is; they take it as an argument, see `i18n/install.ts`). Progress and trends come from `@domain/progress`, the
  attempt history from `@domain/attempts`, error-type labels from `@domain/errorClasses` and skill names from
  `skillLabel(key, language)` in `@domain/skills`.
- `components/PracticeView.tsx`: the home page: `TodayCard.tsx` (T27, today's sheet from `@domain/dailySheet`, kept for
  the day by `lib/dailySheet.ts`; new tasks from `hooks/useTaskIndex.ts`, T28) and one practice queue from `@domain/practiceQueue` (retry / check /
  weak skill), the just-graded strip, Mastered, By subject and Recently graded. Grades named with `lib/names.ts`.
- `components/AnswersView.tsx`: grades grouped by exam, with `BackupControls` (T9); `components/GradeActions.tsx`: correcting
  the points (T13) and grading again (T17), through `lib/gradeActions.ts`; `components/GradeDetail.tsx`: one
  grade, with the submission sections (T1), attempt history and `Sparkline` (T2) and grader badge (T3).
- `components/SkillsView.tsx`: skill statistics (computed by `@domain/skillStats`), trend arrows and `ProgressChart`
  (T7, hand-written SVG), `ExamProjection.tsx` (T20; the season in `lib/examSeason.ts`) and `LostPointsCard.tsx` (T19).
  `components/SetupView.tsx`: the `#/setup` page (T10), with `ApiKeysCard.tsx` (T12, `lib/apiKeys.ts`), `SyncCard.tsx` (0.3.0, sync
  between computers) and `UpdatesCard.tsx` (T11).
- T11 self-update: `components/UpdateBanner.tsx` (the bar under the header, in `App.tsx`), `hooks/useUpdater.ts`
  (status, install and go back, waiting for the restart) and `lib/update.ts` (pure: `bannerFor`, `waitForVersion`).
  Install and go back restart the server, so the page must survive the server being away for a few seconds.
- `components/LatexText.tsx`: model feedback as rich text (`@domain/richText`, T6); `rich={false}` for text that
  isn't markdown (the student's answer, the task, the HVP).
- Look: `index.css` has the tokens (`ground`, `raised`, `tint`, `line`, `faint`, `muted`, `ink-2`, `ink`, `strong`,
  `accent`, `on-accent`, `shade`) and Finlandica (`fonts/`); `components/ui.ts` the shared class lists. Scores are point blocks: `components/PointBlocks.tsx`
  (layout from `@domain/pointBlocks`, `ScoreNumber` for the number).
- Appearance: `components/AppearancePanel.tsx` (the side panel), `hooks/useLook.tsx`, `lib/look.ts` (saving, following
  the system, `applyLook`). The colours are `@domain/palettes`; a test checks that `index.css` starts with its orange
  on light. `useLook` writes `<html data-yo-look>`, which the extension's `appLook.ts` reads: change both together.
- Motion: `lib/motion.ts` (levels, `landingSchedule`), `hooks/useMotion.tsx` (`data-motion` on `<html>`),
  `lib/animatedList.ts` + `hooks/useAnimatedList.ts` (rows folding in and out). The CSS lives in `index.css`.
- `index.css`, `index.html`: Tailwind entry and the page shell (Vite root is `app/`).

**Conventions**

- Style with Tailwind utility classes (Tailwind 4 via `@tailwindcss/vite`); icons from `lucide-react`.
- Colours only through the tokens, never a fixed `white`, `black` or hex: every page has to work on light, tinted and
  black, in any hue. Text on `ink` is `ground`, text on `accent` is `on-accent`. Never put two classes for the same
  property on one element (`text-ink text-ground`): which one wins depends on Tailwind's order, not yours.
- Neutral ink only. The `accent` is for the one main action of a page (`CTA`); a card's own main button is
  `BUTTON_SM_DARK`. No other colours (no red / green for scores): meaning goes with an icon or a word. Points are
  shown as point blocks next to the number.
- Anything that moves is in `index.css` under `[data-motion='full']` / `[data-motion='subtle']`, so the
  Appearance panel's setting and the system's Reduce motion stop it. Timing that JS needs comes from `lib/motion.ts`.
- Finlandica's digits are proportional and look spaced out as tabular figures: use `tabular` only where a number
  changes in place (a count-up).
- No new dependencies inside a round: write `Needs: <package> (why)` in the PR instead.
- Logic that the server or extension could also use belongs in `shared/domain/`. Until the domain lane exports it,
  put a temporary stand-in in `app/lib/pending-domain.ts` and say so under "Notes for other lanes".
- Import shared code through `@domain/...` and `@contract/types`.
- Tests: `app/**/*.test.ts`, run by `npm test`.
- Skill counts and filters come from `row.statusType` through `lib/skillStatus.ts`; never recompute them from
  percentages in a component.
- Anything put into `innerHTML` that isn't KaTeX output is escaped with `lib/escapeHtml.ts`.
- Optional contract fields (`submission`, `attempts`, `grader`) are missing on older grades: show nothing extra then.
- No `@types/react` in the repo: a `key` on one of our own components fails `npm run lint`; wrap it in
  `<Fragment key=…>`.

**Must not touch:** `server/`, `prompts/`, `shared/`, `extension/`, root files (`package.json`, `vite.config.ts`,
`tsconfig.json`, root `README.md`). The API response shapes come from `shared/contract/` and are frozen during a round.
