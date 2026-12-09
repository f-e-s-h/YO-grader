# Lane `domain`: shared pure logic

Read the root `CLAUDE.md` first (lanes, rules, PR format).

**Owns:** everything under `shared/domain/`. The app, the server, the prompts and the extension all import it as
`@domain/...`.

**Key files**

- `skills/index.ts`: `SUBJECTS`, `SKILLS_BY_SUBJECT`, `SKILL_LABELS`, `canonicalizeSkill`, `inferSkillFromText`,
  `inferTaskSkill`, `performanceFromScore`, `normalizeSkillKey`.
- `skills/math.ts`, `skills/physics.ts`, `skills/chemistry.ts`: each subject's skill keys, labels, synonyms and
  patterns.
- `skillStats.ts`: `computeSkillStatistics`. `grades.ts`: `groupByExam`, `formatPoints`, `gradeTitle`, labels.
- `latexSegments.ts`: `parseLatexSegments`.
- `skills.test.ts` + `__snapshots__/skills.txt`: phrase → skill table. `__fixtures__/sample-revisions.json`: a saved
  grade for tests.

**Conventions**

- Pure TypeScript: no Node APIs (`fs`, `path`, `process`) and no DOM APIs. The code runs in the browser, in the
  extension and in Node.
- During a round, add new exports instead of changing existing ones (other lanes compile against today's
  signatures). Note new exports under "Notes for other lanes".
- Types come from `@contract/types`; inside the lane use relative imports.
- The skills snapshot changes only on purpose (`UPDATE_SNAPSHOTS=1 npm test`); list every changed row in the PR.
- Tests: `shared/domain/**/*.test.ts`, run by `npm test`. Use `__fixtures__/`, never `data/`.

**Must not touch:** `shared/contract/`, `app/`, `server/`, `prompts/`, `extension/`, root files.
