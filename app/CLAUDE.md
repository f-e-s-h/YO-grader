# Lane `app`: the React app

Read the root `CLAUDE.md` first (lanes, rules, PR format).

**Owns:** everything under `app/`: the Answers and Skills pages, grade details, navigation, styles and `index.html`.

**Key files**

- `main.tsx`, `App.tsx`: entry point, page state, loading the grades from `GET /api/revisions`.
- `components/AnswersView.tsx`: grades grouped by exam; `components/GradeDetail.tsx`: one grade.
- `components/SkillsView.tsx`: skill statistics (computed by `@domain/skillStats`).
- `components/LatexText.tsx`: text with KaTeX math (segments from `@domain/latexSegments`).
- `utils/scoreTone.ts`: Tailwind classes for score badges (app-only helpers live here).
- `index.css`, `index.html`: Tailwind entry and the page shell (Vite root is `app/`).

**Conventions**

- Style with Tailwind utility classes (Tailwind 4 via `@tailwindcss/vite`); icons from `lucide-react`.
- No new dependencies inside a round: write `Needs: <package> (why)` in the PR instead.
- Logic that the server or extension could also use belongs in `shared/domain/`. Until the domain lane exports it,
  put a temporary stand-in in `app/lib/pending-domain.ts` and say so under "Notes for other lanes".
- Import shared code through `@domain/...` and `@contract/types`.
- Tests: `app/**/*.test.ts`, run by `npm test`.

**Must not touch:** `server/`, `prompts/`, `shared/`, `extension/`, root files (`package.json`, `vite.config.ts`,
`tsconfig.json`, root `README.md`). The API response shapes come from `shared/contract/` and are frozen during a round.
