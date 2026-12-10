# app: the YO Grader web app

The React 19 app served at http://localhost:3000. It has two pages, each with its own URL (hash routes, so Back,
Forward and refresh work):

| Route            | Page                                                                                              |
| ---------------- | ------------------------------------------------------------------------------------------------- |
| `#/answers`      | **Answers** (the default): every saved grade, grouped by Valkolakki exam, newest exam first. Search box, subject chips and a "low confidence only" toggle. Delete hides a grade at once and sends the DELETE after 6 s unless Undo is pressed. |
| `#/answers/<id>` | One grade: the HVP checklist, what was correct, where points were lost and the model approach. An unknown id shows "Grade not found". |
| `#/skills`       | **Skills**: per-subject skill statistics computed from the grades' skill tags. Skills without data are behind "Show N skills without data". |

The UI is in Finnish by default; the FI/EN switch in the header is kept in `localStorage` (`yo-grader.language`).
Model feedback is shown as the model wrote it. If `GET /api/revisions` fails, the page shows an error with Retry
(never the "no grades yet" state); while the first load runs it shows a skeleton.

## How it runs

- `npm run dev` starts `server/index.ts`, which mounts Vite in middleware mode with the root `vite.config.ts`
  (`root: 'app'`). Edits hot-reload.
- `npm run build` builds the app into `dist/` (and the server into `dist/server.cjs`); `npm start` serves it.
- The app talks to the server only through `/api/revisions` (list, `DELETE /api/revisions/:id`). Types come from
  `@contract/types`.

## Layout

| Path                          | What                                                            |
| ----------------------------- | --------------------------------------------------------------- |
| `index.html`, `main.tsx`      | Page shell and React entry (wraps the app in `I18nProvider`)    |
| `App.tsx`                     | Picks the page for the route; load, error and Undo-delete state |
| `router.ts`                   | Hash router: `parseHash`, `routeHash`, `navigate`, `useHashRoute` |
| `i18n/fi.ts`, `i18n/en.ts`    | Every UI string (Finnish is the default); `I18nProvider`, `useI18n` |
| `hooks/useGrades.ts`          | Loads grades; `loading` / `error` / `ready`, refresh on focus   |
| `hooks/usePendingDeletes.ts`  | Delete with Undo (DELETE after `UNDO_DELAY_MS`)                 |
| `lib/`                        | Pure helpers with tests: grade filters, skill status, escaping  |
| `lib/pending-domain.ts`       | Stand-ins for domain exports due in Round 2                     |
| `components/LoadError.tsx`, `Skeleton.tsx`, `NotFound.tsx`, `Toasts.tsx` | Page states and toasts |
| `components/AnswersView.tsx`  | Grades by exam                                                  |
| `components/GradeDetail.tsx`  | One grade in full                                               |
| `components/SkillsView.tsx`   | Skill statistics and evidence per skill                         |
| `components/LatexText.tsx`    | Renders text with `$…$` / `$$…$$` math through KaTeX            |
| `components/Navigation.tsx`   | Header and page tabs                                            |
| `utils/scoreTone.ts`          | Tailwind badge colours for a score                              |
| `index.css`                   | Tailwind import and KaTeX tweaks                                |

Shared logic (exam grouping, point formatting, skill lists and statistics, LaTeX parsing) lives in `shared/domain/`
and is imported as `@domain/...`.

## Tests

Put unit tests next to the code as `*.test.ts`; `npm test` finds them. Today: `router.test.ts`, `lib/*.test.ts`
and `i18n/language.test.ts` (which also checks that fi and en have the same keys).

## Adding a UI string

Add it to `i18n/fi.ts` first; the `Messages` type then makes `i18n/en.ts` fail to compile until it has the same key.
Read strings with `const { t } = useI18n()`. Strings may use `` `code` ``, `**bold**` and `*italics*`, rendered by
`components/InlineText.tsx`.
