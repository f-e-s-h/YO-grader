# Lane `app`: the React app

Read the root `CLAUDE.md` first (lanes, rules, PR format).

**Owns:** everything under `app/`: the Answers and Skills pages, grade details, navigation, styles and `index.html`.

**Key files**

- `main.tsx`, `App.tsx`: entry point; App picks the page for the route and holds the load and Undo-delete state.
- `router.ts`: hash routes `#/answers`, `#/answers/<id>`, `#/skills` (no router library).
- `i18n/fi.ts`, `i18n/en.ts`: every UI string. Finnish is the default. Never hard-code UI text in a component; model
  feedback is never translated.
- `hooks/useGrades.ts` (loading / error / ready), `hooks/usePendingDeletes.ts` (delete with Undo).
- `lib/`: pure helpers with tests (`grades.ts` filters, `skillStatus.ts`, `escapeHtml.ts`, `katexHtml.ts`).
- `components/AnswersView.tsx`: grades grouped by exam; `components/GradeDetail.tsx`: one grade.
- `components/SkillsView.tsx`: skill statistics (computed by `@domain/skillStats`).
- `components/LatexText.tsx`: text with KaTeX math (segments from `@domain/latexSegments`).
- `utils/scoreTone.ts`: Tailwind classes for score badges.
- `index.css`, `index.html`: Tailwind entry and the page shell (Vite root is `app/`).

**Conventions**

- Style with Tailwind utility classes (Tailwind 4 via `@tailwindcss/vite`); icons from `lucide-react`.
- No new dependencies inside a round: write `Needs: <package> (why)` in the PR instead.
- Logic that the server or extension could also use belongs in `shared/domain/`. Until the domain lane exports it,
  put a temporary stand-in in `app/lib/pending-domain.ts` and say so under "Notes for other lanes".
- Import shared code through `@domain/...` and `@contract/types`.
- Tests: `app/**/*.test.ts`, run by `npm test`.
- Skill counts and filters come from `row.statusType` through `lib/skillStatus.ts`; never recompute them from
  percentages in a component.
- Anything put into `innerHTML` that isn't KaTeX output is escaped with `lib/escapeHtml.ts`.

**Must not touch:** `server/`, `prompts/`, `shared/`, `extension/`, root files (`package.json`, `vite.config.ts`,
`tsconfig.json`, root `README.md`). The API response shapes come from `shared/contract/` and are frozen during a round.
