# app: the YO Grader web app

The React 19 app served at http://localhost:3000. Each page has its own URL (hash routes, so Back, Forward and
refresh work):

| Route            | Page                                                                                              |
| ---------------- | ------------------------------------------------------------------------------------------------- |
| `#/practice`     | **Harjoittele / Practice** (the default): **Tänään / Today** (T27, `dailySheet` from `@domain/dailySheet`): the day's tasks, ones never done marked **uusi / new** (T28, `hooks/useTaskIndex.ts`), ticked when graded, kept for the day in `localStorage` (`yo-grader.dailySheet`). Then what to practise next, as one queue, most needed first (`practiceSchedule` from `@domain/practiceQueue`), without today's tasks and with a line about the tasks still resting (T18): grades under 70 % to retry, low-confidence grades to check, and weak skills (average under 65 % over two or more grades) with the retries they cover. The first card is open with the grade's point blocks and a button (open the exam on Valkolakki; the page's one coloured button is on today's next task, or here when today is done); the rest have a quick link. A grade that arrived since the last visit lands in a strip at the top first. Beside the queue: **Hallussa / Mastered** (90 % or more), **Aineittain / By subject** (average of the last five grades) and **Viimeksi arvioitu / Recently graded**. |
| `#/answers`      | **Answers**: every saved grade, grouped by Valkolakki exam, newest exam first. Search box, subject chips and a "low confidence only" toggle. Delete hides a grade at once and sends the DELETE after 6 s unless Undo is pressed. **Export** downloads every grade as a backup file (`GET /api/export`); **Import** sends one back (`POST /api/import`) and shows how many grades were added, replaced and kept. |
| `#/answers/<id>` | One grade: the score as a number and point blocks (one square per point, grouped by HVP criterion), the HVP checklist, what was correct, where points were lost (with a readable error type) and the model approach. Grades made from Round 2 on also show collapsible **Your answer**, **Task** and **HVP** sections, a badge with the model that graded, and, after a regrade, "Attempt N" with the points history and a sparkline. An unknown id shows "Grade not found". |
| `#/skills`       | **Skills**: a progress chart per subject (each grade's result and a rolling average) and per-subject skill statistics computed from the grades' skill tags, with a trend arrow per skill. The subject chips filter the whole page, the count of graded answers included. Skills without data are behind "Show N skills without data". |
| `#/setup`        | **Setup check** (the **Asennus** / Setup link in the header, also linked from the empty state and the load error): the server's version, **API keys** (T12: save, test, replace or remove the DeepSeek key, with its balance; the key itself never comes back from the server), **Updates** (T11), sync and how to connect the extension. Works even when the grades fail to load. |

**Updates (T11, portable build only).** A bar under the header (`UpdateBanner`) shows one of: a new version is
available (**Päivitä nyt** / Update now, **Mitä uutta** / What's new), a fix is downloaded and installs at the next
start (**Käynnistä uudelleen nyt** / Restart now), YO Grader was just updated, or a new version didn't start and
YO Grader went back. Update now calls `POST /api/update/install`, shows "Updating…" and reloads the page once
`/api/health` reports the new version (after 90 s it says what to check instead). A dismissed bar stays hidden for
that version until the tab is closed. The Setup page's **Updates** card has the version, Check now, Go back to the
previous version and the **Install fixes automatically** switch. A source install (git) shows only how to update with
`git pull`.

**Look.** One neutral ink and one accent colour in Finlandica (bundled in `fonts/`, SIL OFL 1.1, see
`fonts/OFL.txt`), roomy, desktop only. The accent is only for the one main action of a page (`CTA` in
`components/ui.ts`); everything else is neutral, and meaning never rests on colour alone (an icon or a word goes with
it). Scores are point blocks
(`components/PointBlocks.tsx`, layout from `@domain/pointBlocks`): full, half or empty squares, grouped by criterion
when the criteria add up. The tokens (`ground`, `raised`, `tint`, `line`, `faint`, `muted`, `ink-2`, `ink`, `strong`,
`accent`, …) are in `index.css`; their values come from `@domain/palettes`.

**Appearance.** The header's **Ulkoasu** / Appearance button opens a side panel (`components/AppearancePanel.tsx`) that
slides in from the right and stays open while you move around the app. The page makes room for it (narrower than 1100 px it covers the page's edge). It has:

- **Väri / Colour**: orange (the default), blue, or your own hue on a slider. The shade is picked so the button's text
  stays readable at every hue (yellows get dark text).
- **Tausta / Background**: light, tinted (dark in the picked colour: warm brown with orange, navy with blue) or black.
  **Vaihda tietokoneen mukaan** / Follow your computer (on by default) uses light while the system is light and the dark
  background picked last while it is dark. Picking a background by hand turns it off.
- **Liike / Motion**, see below.

Colour and background are kept in `localStorage` (`yo-grader.look`). `lib/look.ts` puts the colours on `<html>` as CSS
variables, and `index.html` paints the last page colour before the app loads, so dark never flashes white. The browser
extension follows the motion setting, and uses the colour on its Options page: `hooks/useLook.tsx` leaves them on
`<html data-yo-look>` for it. Its grading panel takes Valkolakki's own theme instead.

**Motion.** A new grade's blocks land one by one, criterion by criterion, and its number counts up (signature); a
grade shown again fills quickly (subtle). The practice queue folds cards in and out, bars grow and new rows flash;
pages fade in; the tab bar slides; a dot grid with a slow light sits behind the header; colours fade over when the
look changes. The Appearance panel's **Liike** setting (Kaikki / Hillitty / Pois, `localStorage` `yo-grader.motion`) picks full, subtle or none, and the system's
Reduce motion setting always turns it off (`data-motion` on `<html>`, `hooks/useMotion.tsx`, `lib/motion.ts`).

The UI is in Finnish by default; the FI/EN switch in the header is kept in `localStorage` (`yo-grader.language`).
Model feedback is shown as the model wrote it. If `GET /api/revisions` fails, the page shows an error with Retry
(never the "no grades yet" state); while the first load runs it shows a skeleton.

Model feedback is rendered as rich text (`parseRichText` from `@domain/richText`): **bold**, *italics*, lists and
paragraphs, with math. The student's answer, the task and the HVP are not markdown, so they show math and line breaks
only (`<LatexText rich={false}>`).

## How it runs

- `npm run dev` starts `server/index.ts`, which mounts Vite in middleware mode with the root `vite.config.ts`
  (`root: 'app'`). Edits hot-reload.
- `npm run build` builds the app into `dist/` (and the server into `dist/server.cjs`); `npm start` serves it.
- The app talks to the server through `/api/revisions` (list, `DELETE /api/revisions/:id`, and `/correction` and `/regrade` under a grade), `/api/export`,
  `/api/import`, `/api/health*`, `/api/settings/api-keys`, `/api/sync*` and `/api/update*`. Types come from `@contract/types`.

## Layout

| Path                          | What                                                            |
| ----------------------------- | --------------------------------------------------------------- |
| `index.html`, `main.tsx`      | Page shell and React entry (wraps the app in `I18nProvider`)    |
| `App.tsx`                     | Picks the page for the route; load, error and Undo-delete state |
| `router.ts`                   | Hash router: `parseHash`, `routeHash`, `navigate`, `useHashRoute` (`practice`, `answers`, `grade`, `skills`, `setup`); `DEFAULT_ROUTE` is practice |
| `i18n/fi.ts`, `i18n/en.ts`    | Every UI string (Finnish is the default); `I18nProvider`, `useI18n` |
| `hooks/useGrades.ts`          | Loads grades; `loading` / `error` / `ready`, refresh on focus and on the server's events (`lib/liveEvents.ts`, T21) |
| `hooks/usePendingDeletes.ts`  | Delete with Undo (DELETE after `UNDO_DELAY_MS`)                 |
| `lib/`                        | Pure helpers with tests: grade filters, skill status, escaping, chart geometry (`chartGeometry.ts`), backup files (`backup.ts`), the health payload (`health.ts`), the API key calls and balance texts (`apiKeys.ts`), the number by a trend arrow (`trend.ts`), names of grades and exams in the UI language (`names.ts`; skills are named by `skillLabel` from `@domain/skills`), motion levels and landing timing (`motion.ts`), list enter/leave states (`animatedList.ts`), the look (`look.ts`: saving, following the system, putting the colours on the page) |
| `hooks/useMotion.tsx`         | `MotionProvider` and `useMotion`: the motion setting, the system's Reduce motion, `data-motion` on `<html>` |
| `hooks/useLook.tsx`           | `LookProvider` and `useLook`: colour, background and following the system; tells the extension |
| `hooks/useAnimatedList.ts`    | Keeps leaving rows for their fold-out; `useDelayedValue` (the queue waits for a landing) |
| `components/TodayCard.tsx`    | Today's sheet on it (T27); `lib/dailySheet.ts` keeps the day's choice, `hooks/useToday.ts` notices midnight |
| `components/PracticeView.tsx` | The practice page: just-graded strip, today's sheet, the queue, Mastered, By subject, Recently graded |
| `components/PointBlocks.tsx`  | Point blocks with their landing, and `ScoreNumber` (counts up with the blocks) |
| `components/ui.ts`            | The shared class lists: page title and lead, `CTA`, buttons, links, cards, tags, inputs |
| `components/Notice.tsx`, `EmptyState.tsx` | A short ok / info / error message; the no-grades-yet steps |
| `fonts/`                      | Finlandica (latin and latin-ext, variable weight) and its licence |
| `components/LoadError.tsx`, `Skeleton.tsx`, `NotFound.tsx`, `Toasts.tsx` | Page states and toasts |
| `components/AnswersView.tsx`  | Grades by exam                                                  |
| `components/GradeDetail.tsx`  | One grade in full: submission sections, attempts, grader badge  |
| `components/Sparkline.tsx`    | The attempt history's small SVG line                            |
| `components/SkillsView.tsx`   | Skill statistics, trend arrows and evidence per skill           |
| `components/ProgressChart.tsx`| A subject's progress chart (hand-written SVG, no chart library) |
| `components/BackupControls.tsx` | Export and Import on the Answers page                         |
| `components/SyncCard.tsx`     | The Setup page's sync card: Google Drive folder buttons, computers, Sync now (`lib/sync.ts`) |
| `components/ReportProblem.tsx` | Copy debug info and Report a problem on a grade (`lib/clipboard.ts`, `lib/bugReport.ts`) |
| `components/SetupView.tsx`    | The Setup check page                                            |
| `components/ApiKeysCard.tsx`  | The API keys card on it (T12)                                   |
| `components/UpdateBanner.tsx`, `components/UpdatesCard.tsx` | T11: the update bar under the header and the Setup page's Updates card |
| `hooks/useUpdater.ts`         | T11: update status, polling while busy, install / go back with the wait for the restart |
| `lib/update.ts`               | T11: reading `UpdateResponse`, `bannerFor` (which bar to show), `waitForVersion`, `shortNotes` |
| `components/LatexText.tsx`    | Rich text (markdown + `$…$` / `$$…$$` math through KaTeX)       |
| `components/Navigation.tsx`   | Header: wordmark, the three page tabs with their sliding bar, Setup, Appearance and FI / EN |
| `components/AppearancePanel.tsx` | The Appearance side panel: colour, background, motion |
| `index.css`                   | Tailwind import, the font and colour tokens, point blocks, motion (landing, folds, page change, ambient) and KaTeX tweaks |

Shared logic (exam grouping, point formatting, skill lists and statistics, LaTeX parsing) lives in `shared/domain/`
and is imported as `@domain/...`.

## Tests

Put unit tests next to the code as `*.test.ts`; `npm test` finds them. Today: `router.test.ts`, `lib/*.test.ts`
(including `names`, `motion`, `look` and `animatedList`) and `i18n/language.test.ts` (which also checks that fi and en have the same keys).

The repo has no `@types/react`, so JSX props are type-checked loosely and a `key` on one of our own components is a
type error: wrap the component in `<Fragment key=…>`, or call a render function, as `LatexText.tsx` does.

## Adding a UI string

Add it to `i18n/fi.ts` first; the `Messages` type then makes `i18n/en.ts` fail to compile until it has the same key.
Read strings with `const { t } = useI18n()`. Strings may use `` `code` ``, `**bold**` and `*italics*`, rendered by
`components/InlineText.tsx`.
