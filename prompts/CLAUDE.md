# Lane `prompts`: the grading prompt text

Read the root `CLAUDE.md` first (lanes, rules, PR format).

**Owns:** everything under `prompts/`: the `.md` prompt files, `loader.ts`, the snapshot tests and (from PT3) `eval/`.

**Key files**

- `system-template.md`: the system prompt with `{{placeholders}}`.
- `common-input.md`, `common-scoring.md`, `output-schema.md`: text shared by every subject.
- `error-classes.md`: what each `errorClassification` value means (T4). The values come from `ERROR_CLASSES` in
  `@contract/types`; the loader fills them in. A new contract class without a line here is listed bare and fails
  a test, so add its line.
- `subjects/math-common.md` (with `{{mathStructure}}`), `subjects/math-structure-pitka.md`,
  `subjects/math-structure-lyhyt.md`, `subjects/physics.md`, `subjects/chemistry.md`: each subject's YTL grading
  rules. The extension sends only a task's own criteria, so YTL's general rules (the text before the first task in
  `https://tiedostot.ylioppilastutkinto.fi/kokeet/<date>_<subject>_fi/grading-instructions.html`) have to be in these
  files. Take them from there, and check a new exam's text for changes. Exam-structure blocks say "normally" and defer
  to the request's maximum score; don't write an exam structure from memory.
- `task-skills.md`: T28's prompt, which labels an opened exam's tasks with their skill. It isn't part of the grading prompt.
- `roles/*.md`, `languages/*.md`: the role line per subject/level and the feedback-language line.
- `loader.ts`: reads the files from `<cwd>/prompts` and exports `getTypedAnswerSystemPrompt`,
  `buildTypedAnswerUserPrompt`, `MathLevel`, `FeedbackLanguage`, `TypedAnswerPromptInput`.
- `prompts.test.ts` + `__snapshots__/`: the exact prompt for every subject × math level × language, plus checks
  for the PT1/PT2 leftovers.
- `eval/`: the grading regression set (`eval/README.md`). Real answers go in the gitignored `eval/cases.local/`.
  Run it before and after a prompt change; it costs API credits.

**Conventions**

- The snapshot tests guard the prompt text. Update a snapshot only on purpose (`UPDATE_SNAPSHOTS=1 npm test`) and
  list every text change in the PR.
- Each `.md` file ends with one newline, which the loader strips. Placeholders are `{{name}}`, filled in one pass.
  `.md` files are not formatted by Prettier, so whitespace in them is kept exactly.
- Keep the exported functions' signatures; the server calls them.
- The skill keys in the prompt come from `@domain/skills`; don't hard-code them. The error classes come from
  `ERROR_CLASSES` in `@contract/types`; don't hard-code them either. The subject files' longer error lists are
  descriptive guidance for `pointsLostExplanation` only.

**Must not touch:** `server/` (it only calls the loader), `shared/`, `app/`, `extension/`, root files.
