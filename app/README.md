# app: the YO Grader web app

The React 19 app served at http://localhost:3000. Each page has its own URL (hash routes, so Back, Forward and
refresh work):

| Route            | Page                                                                                              |
| ---------------- | ------------------------------------------------------------------------------------------------- |
| `#/answers`      | **Answers** (the default): every saved grade, grouped by Valkolakki exam, newest exam first. Search box, subject chips and a "low confidence only" toggle. Delete hides a grade at once and sends the DELETE after 6 s unless Undo is pressed. **Export** downloads every grade as a backup file (`GET /api/export`); **Import** sends one back (`POST /api/import`) and shows how many grades were added, replaced and kept. |
| `#/answers/<id>` | One grade: the HVP checklist, what was correct, where points were lost (with a readable error type) and the model approach. Grades made from Round 2 on also show collapsible **Your answer**, **Task** and **HVP** sections, a badge with the model that graded, and, after a regrade, "Attempt N" with the points history and a sparkline. An unknown id shows "Grade not found". |
| `#/skills`       | **Skills**: a progress chart per subject (each grade's result and a rolling average) and per-subject skill statistics computed from the grades' skill tags, with a trend arrow per skill. Skills without data are behind "Show N skills without data". |
| `#/setup`        | **Setup check** (the stethoscope icon in the header, also linked from the empty state and the load error): the server's version, which AI providers have a key (yes / no only, from `GET /api/health`), **Updates** (T11), sync, and how to connect the extension. Works even when the grades fail to load. |

**Updates (T11, portable build only).** A bar under the header (`UpdateBanner`) shows one of: a new version is
available (**Päivitä nyt** / Update now, **Mitä uutta** / What's new), a fix is downloaded and installs at the next
start (**Käynnistä uudelleen nyt** / Restart now), YO Grader was just updated, or a new version didn't start and
YO Grader went back. Update now calls `POST /api/update/install`, shows "Updating…" and reloads the page once
`/api/health` reports the new version (after 90 s it says what to check instead). A dismissed bar stays hidden for
that version until the tab is closed. The Setup page's **Updates** card has the version, Check now, Go back to the
previous version and the **Install fixes automatically** switch. A source install (git) shows only how to update with
`git pull`.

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
- The app talks to the server through `/api/revisions` (list, `DELETE /api/revisions/:id`), `/api/export`,
  `/api/import`, `/api/health`, `/api/sync*` and `/api/update*`. Types come from `@contract/types`.

## Layout

| Path                          | What                                                            |
| ----------------------------- | --------------------------------------------------------------- |
| `index.html`, `main.tsx`      | Page shell and React entry (wraps the app in `I18nProvider`)    |
| `App.tsx`                     | Picks the page for the route; load, error and Undo-delete state |
| `router.ts`                   | Hash router: `parseHash`, `routeHash`, `navigate`, `useHashRoute` (`answers`, `grade`, `skills`, `setup`) |
| `i18n/fi.ts`, `i18n/en.ts`    | Every UI string (Finnish is the default); `I18nProvider`, `useI18n` |
| `hooks/useGrades.ts`          | Loads grades; `loading` / `error` / `ready`, refresh on focus   |
| `hooks/usePendingDeletes.ts`  | Delete with Undo (DELETE after `UNDO_DELAY_MS`)                 |
| `lib/`                        | Pure helpers with tests: grade filters, skill status, escaping, chart geometry (`chartGeometry.ts`), backup files (`backup.ts`), the health payload (`health.ts`), the number by a trend arrow (`trend.ts`) |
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
| `components/UpdateBanner.tsx`, `components/UpdatesCard.tsx` | T11: the update bar under the header and the Setup page's Updates card |
| `hooks/useUpdater.ts`         | T11: update status, polling while busy, install / go back with the wait for the restart |
| `lib/update.ts`               | T11: reading `UpdateResponse`, `bannerFor` (which bar to show), `waitForVersion`, `shortNotes` |
| `components/LatexText.tsx`    | Rich text (markdown + `$…$` / `$$…$$` math through KaTeX)       |
| `components/Navigation.tsx`   | Header and page tabs                                            |
| `utils/scoreTone.ts`          | Tailwind badge colours for a score                              |
| `index.css`                   | Tailwind import and KaTeX tweaks                                |

Shared logic (exam grouping, point formatting, skill lists and statistics, LaTeX parsing) lives in `shared/domain/`
and is imported as `@domain/...`.

## Tests

Put unit tests next to the code as `*.test.ts`; `npm test` finds them. Today: `router.test.ts`, `lib/*.test.ts`
and `i18n/language.test.ts` (which also checks that fi and en have the same keys).

The repo has no `@types/react`, so JSX props are type-checked loosely and a `key` on one of our own components is a
type error: wrap the component in `<Fragment key=…>`, or call a render function, as `LatexText.tsx` does.

## Adding a UI string

Add it to `i18n/fi.ts` first; the `Messages` type then makes `i18n/en.ts` fail to compile until it has the same key.
Read strings with `const { t } = useI18n()`. Strings may use `` `code` ``, `**bold**` and `*italics*`, rendered by
`components/InlineText.tsx`.
