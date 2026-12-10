# Lane `contract`: shared types and API shapes

Read the root `CLAUDE.md` first (lanes, rules, PR format).

**Owns:** everything under `shared/contract/`. Imported everywhere as `@contract/types`.

**Key files**

- `types.ts`: `Subject`, `RevisionGradingResult` (a saved grade and the API's revision shape), `GradedRevisionTask`,
  `RevisionCriterionItem`, `TaskSkill`, `SkillStat`, `SkillEvidenceItem`, `ConfidenceLevel`, `TaskStatus`. Since
  0.2.0 also the T1–T10 shapes: `RevisionSubmission`, `RevisionAttempt`, `GraderInfo`, `ERROR_CLASSES` /
  `ErrorClass`, `ApiErrorResponse`, `RevisionByTaskResponse`, `ProgressPoint`, `SkillTrend`, `ExportFile`,
  `ImportResponse`, `HealthResponse`.
- `CHANGELOG.md`: one entry per contract change, saying who fills and who reads each new field.

**Conventions**

- Frozen during a round. It changes only between rounds, in one small PR (lanes `infra` + `contract`) that merges
  before the next round starts.
- Additive only: new optional fields and new types. Never rename, remove or narrow a field; old grades in users'
  `data/revisions.json` must still load.
- Types and constants only: no logic, no Node or DOM APIs.
- Document each new field with a comment saying who fills it and who reads it.

**Must not touch:** anything outside `shared/contract/` (the consumers are updated by their own lanes in the next
round).
