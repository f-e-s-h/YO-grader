# shared/contract: types shared by the app, the server and the extension

`types.ts` defines the shape of a saved grade (`RevisionGradingResult`) as it is stored in `data/revisions.json`,
returned by `GET /api/revisions` and `GET /api/grade-answer/status/:jobId`, and shown by the app and the extension
panel. Import it as `@contract/types`.

| Type                    | What                                                                            |
| ----------------------- | ------------------------------------------------------------------------------- |
| `RevisionGradingResult` | One graded answer: score, confidence, tasks, Valkolakki exam metadata            |
| `GradedRevisionTask`    | One task in a grade: score, skills, HVP checklist, feedback fields              |
| `RevisionCriterionItem` | One HVP criterion: points allocated and earned, status, feedback                |
| `TaskSkill`             | A skill tag and how the task did on it (strong / adequate / weak)               |
| `SkillStat`, `SkillEvidenceItem` | Skill statistics as computed by `@domain/skillStats`                   |
| `Subject`, `TaskStatus`, `ConfidenceLevel` | Small enums                                                  |

Changes are additive and happen only between rounds; see `CLAUDE.md`.
