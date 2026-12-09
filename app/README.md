# app: the YO Grader web app

The React 19 app served at http://localhost:3000. It has two pages:

- **Answers**: every saved grade, grouped by Valkolakki exam, newest exam first. Clicking a grade opens its details:
  the HVP checklist, what was correct, where points were lost and the model approach.
- **Skills**: per-subject skill statistics computed from the grades' skill tags.

## How it runs

- `npm run dev` starts `server/index.ts`, which mounts Vite in middleware mode with the root `vite.config.ts`
  (`root: 'app'`). Edits hot-reload.
- `npm run build` builds the app into `dist/` (and the server into `dist/server.cjs`); `npm start` serves it.
- The app talks to the server only through `/api/revisions` (list, `DELETE /api/revisions/:id`). Types come from
  `@contract/types`.

## Layout

| Path                          | What                                                            |
| ----------------------------- | --------------------------------------------------------------- |
| `index.html`, `main.tsx`      | Page shell and React entry                                      |
| `App.tsx`                     | Navigation state, loads and deletes grades                      |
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

Put unit tests next to the code as `*.test.ts`; `npm test` finds them.
