# prompts/eval: grading regression set

A small set of answers with their HVP and a trusted score, and a script that grades them through a running YO Grader
server and reports how far the grader is from the trusted score. Run it before and after a prompt change and compare
the mean absolute error (MAE) per subject.

**Each run costs API credits:** every case is one real grading call with the server's model and API key.

## Running it

1. Start the server with an API key set: `npm run dev`.
2. In another terminal:

   ```bash
   npx tsx prompts/eval/run.ts
   ```

   Options: `--cases <dir>` (default `prompts/eval/cases`), `--server <url>` (default `http://127.0.0.1:3000`),
   `--language fi|en` (default `fi`). To run your real answers: `--cases prompts/eval/cases.local`.

The script only talks to the server over HTTP (`POST /api/grade-answer`, then polls
`/api/grade-answer/status/:id`), so it grades with exactly what the server runs. It prints each case's score against
its `trueScore`, then the MAE per subject (math split by level). Cases that fail are listed and left out of the MAE,
and the script then exits with code 1.

The server saves every graded answer like any other, so eval runs show up in the app's answer list (exam title
"YO Grader eval"). Delete them there if you don't want them.

## Case format

One JSON file per case, `cases/*.json`:

| Field          | Type                             | Notes                                                        |
| -------------- | -------------------------------- | ------------------------------------------------------------ |
| `subject`      | `"math" \| "physics" \| "chemistry"` |                                                          |
| `mathLevel`    | `"pitka" \| "lyhyt"`, optional   | Math only. Without it the server grades as pitkä.            |
| `questionId`   | string                           | Task number, e.g. `"2.1"`.                                   |
| `questionText` | string                           | The task text, LaTeX between `$...$`. May be empty.          |
| `answerText`   | string                           | The student's typed answer.                                  |
| `hvpText`      | string                           | The task's "hyvän vastauksen piirteet".                      |
| `hvpVersion`   | string, optional                 | `"Alustavat"` or `"Lopulliset"`.                             |
| `maxScore`     | number                           | Sent to the server as the maximum score.                     |
| `trueScore`    | number                           | The trusted score (e.g. a teacher's or the official one).    |
| `source`       | string                           | Where the case and its `trueScore` come from.                |

Image answers are not supported yet.

## Real answers stay local

The two committed cases are made up, only to show the format. Put real student answers and real scores in
`prompts/eval/cases.local/`, which is gitignored, and never commit them.
