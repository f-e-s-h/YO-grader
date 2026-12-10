# shared/domain: pure logic shared by every part

Framework-free TypeScript used by the app, the server, the prompt loader and the extension. Import it as
`@domain/<file>` (for example `@domain/skills`, `@domain/grades`).

## Modules

| Module             | Exports                                                                                                   |
| ------------------ | --------------------------------------------------------------------------------------------------------- |
| `skills/`          | Skill keys per subject (`MATH_SKILLS`, `PHYSICS_SKILLS`, `CHEMISTRY_SKILLS`, `SKILLS_BY_SUBJECT`, `SUBJECTS`), `SKILL_LABELS`, `normalizeSkillKey`, `canonicalizeSkill`, `inferSkillFromText`, `inferTaskSkill`, `performanceFromScore` |
| `skillStats.ts`    | `computeSkillStatistics(grades, subject)`, `calculateConfidence`                                           |
| `grades.ts`        | `groupByExam`, `formatPoints`, `gradeTitle`, `subjectLabel`, `valkolakkiExamUrl`, `criterionStatus`, `CRITERION_SYMBOL` |
| `latexSegments.ts` | `parseLatexSegments(text)` → text / inline-math / display-math segments                                   |

### Skills

Each subject has its own file in `skills/`: its keys, labels, synonym table and matching patterns. `skills/index.ts`
combines them. `canonicalizeSkill(phrase, subject?)` maps a model's free-text tag to a key: chemistry only looks at
chemistry patterns; math and physics check exact keys, then the subject's synonyms, then both synonym tables, then
math and physics partial patterns, in that order. `inferSkillFromText(text, subject)` picks one skill for an untagged
task from its text.

`experimental_methods` and `data_analysis` are shared by physics and chemistry; their labels live in `physics.ts`.
Statistics are always keyed by (subject, skill).

## Tests

- `skills.test.ts` snapshots a table of phrases → `canonicalizeSkill` / `inferSkillFromText` in
  `__snapshots__/skills.txt`. Some rows are known to be wrong (items S1 and S2 in `docs/plan/IMPROVEMENTS.md`); a fix
  shows up as a diff there.
- `__fixtures__/sample-revisions.json` is a saved grade in the format of `data/revisions.json`.
