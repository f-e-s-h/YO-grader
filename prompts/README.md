# prompts: grading instructions

The text the grading model receives, one file per block, assembled by `loader.ts`.

## How the system prompt is built

`getTypedAnswerSystemPrompt(subject, mathLevel?, language = 'fi')` fills `system-template.md`:

| Placeholder         | Source                                                                    |
| ------------------- | ------------------------------------------------------------------------- |
| `{{roleLine}}`      | `roles/math-pitka.md`, `roles/math-lyhyt.md`, `roles/physics.md`, `roles/chemistry.md` (math without a level uses pitkä) |
| `{{commonInput}}`   | `common-input.md`                                                         |
| `{{subjectRules}}`  | math: `subjects/math-common.md` with `{{mathStructure}}` from `subjects/math-structure-pitka.md` or `subjects/math-structure-lyhyt.md` (no level: pitkä); `subjects/physics.md`, `subjects/chemistry.md` |
| `{{commonScoring}}` | `common-scoring.md`                                                       |
| `{{languageLine}}`  | `languages/fi.md` or `languages/en.md`                                    |
| `{{skillKeys}}`     | the subject's skill keys from `@domain/skills`, quoted                    |
| `{{errorClassList}}` | one `- <class>: <description>` line per value of `ERROR_CLASSES` (`@contract/types`), in contract order, described by `error-classes.md` |
| `{{outputSchema}}`  | `output-schema.md`, with `{{subject}}` and `{{errorClasses}}` (`ERROR_CLASSES` joined with ` \| `) filled in |

`buildTypedAnswerUserPrompt(input)` builds the user message (exam, task, maximum score, HVP version, task text, HVP,
answer, image count) in code. When the answer text marks more images (`[kuva N]`) than were attached, it says how many
are missing and that the numbers may not match the attachments (PT4).

`getTaskSkillsSystemPrompt(subject)` and `buildTaskSkillsUserPrompt(tasks)` are a separate, small prompt (`task-skills.md`):
it labels the tasks of an opened exam with their skill (T28). A long task text is cut in the middle, because a subtask's
own question comes last.

The files are read at runtime from `path.join(process.cwd(), 'prompts')` and cached, so the server must run from the
repo root (as `npm run dev` and `npm start` do). Each file's final newline is not part of the text. An unknown
placeholder throws.

`error-classes.md` only describes the error classes (T4): one `<class>: <description>` line per value. The values
and their order come from the contract's `ERROR_CLASSES`. The loader throws if the file describes a class twice or one
that is not in the contract. A contract class with no line is still listed to the model, without a description, so
grading keeps working; the test `error-classes.md describes every value of ERROR_CLASSES` fails until it gets one.

## Tests

`npm test` runs `prompts.test.ts`, which compares the full prompts with `__snapshots__/*.txt`. After an intended
change, run `UPDATE_SNAPSHOTS=1 npm test` and review the snapshot diff: it is exactly what the model will see. It
also checks that the lyhyt prompt has no long-math exam structure (PT1) and that no prompt asks for a text score
format, code execution or web sources (PT2).

## Eval set

`eval/` holds graded example answers and `eval/run.ts`, which grades them through a running server and reports the
mean absolute error per subject. See `eval/README.md`. Each run costs API credits.
