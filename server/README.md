# server: the YO Grader API

An Express server that grades one typed answer at a time and stores the grades. It listens on `127.0.0.1:3000` only.

## Routes

| Route                                 | What                                                                      |
| ------------------------------------- | ------------------------------------------------------------------------- |
| `GET /api/health`                     | `{ status: 'ok', timestamp }`                                             |
| `POST /api/grade-answer`              | Validates the answer, starts a grading job, replies `202 { jobId }`       |
| `GET /api/grade-answer/status/:jobId` | `processing`, `completed` (with the revision) or `failed` (with an error) |
| `GET /api/revisions`                  | All saved grades, newest first, with skill tags normalized                |
| `DELETE /api/revisions/:id`           | Deletes one grade                                                         |

Errors on `/api/*` are always JSON (`{ success: false, error }`). A request body over the 20 MB JSON limit gets a
`413` that says the answer's images are too large. Grading jobs live in memory for 2 hours.

## Security

- **Host check (every route).** Only requests whose `Host` header is `localhost:3000` or `127.0.0.1:3000` are served;
  anything else gets a `403`. This stops a DNS-rebinding page from reading your grades.
- **Origin check (`/api/*`).** Requests with an `Origin` header are accepted only from `http://localhost:3000`,
  `http://127.0.0.1:3000` and the browser extension. Requests without an `Origin` (page loads, curl) are allowed.
- **`EXTENSION_ID` (optional, in `.env`).** When set, the only extension origin accepted is
  `chrome-extension://<EXTENSION_ID>`, so another installed extension can't grade on your API key. When unset, any
  `chrome-extension://` origin is accepted, as before. Find the ID on `chrome://extensions` (Developer mode) under
  YO Grader, and restart the server after changing it.

## Grading

`gradingService.gradeTypedAnswer` builds the prompts (`prompts/loader.ts`), then tries the models in order: DeepSeek
(when `DEEPSEEK_API_KEY` is set; Pro for text, Flash when there are images) and then the Gemini models (when
`GEMINI_API_KEY` is set).

- **Deadline.** The whole cascade, retries included, has `GRADING_DEADLINE_MS` (3.5 minutes). Every provider call
  gets an `AbortSignal` for the time left; when it runs out the job fails with "Grading took too long". It stays
  under the extension's 4-minute polling timeout, so a grade never appears after the extension gave up.
- **Retries.** A call is retried on HTTP status 429, 503, 500, 502 and 504 (`err.status`, never the message text),
  waiting for the provider's `Retry-After` (or Gemini's `RetryInfo`) when it sends one, else an exponential backoff.
  A wait that would pass the deadline is skipped and the next model runs.
- **Truncation.** A reply cut off by the output-token limit (DeepSeek `finish_reason: 'length'`, Gemini
  `finishReason: 'MAX_TOKENS'`) throws `TruncatedOutputError`, and the next model is tried; a partial grade is never
  saved.
- **Validation.** `toGradingResult` coerces numbers, clamps each criterion's `pointsEarned` to
  `0..pointsAllocated`, and when the criteria don't add up to the score uses their sum (clamped to `maxScore`),
  lowers the confidence to at most Medium and adds a note to `confidenceNotes`.

| File                                      | What                                                                    |
| ----------------------------------------- | ----------------------------------------------------------------------- |
| `gradingService.ts`                       | `gradeTypedAnswer` (cascade + deadline); re-exports the grading pieces |
| `grading/attempts.ts`                     | The model list from the API keys; `describeGradingSetup`                |
| `grading/retry.ts`                        | `callWithRetry`, `parseRetryAfter`                                      |
| `grading/modelJson.ts`                    | `robustJsonParse`: code fences, surrounding text, truncated JSON        |
| `grading/toGradingResult.ts`              | Model JSON → `RevisionGradingResult`, with the checks above             |
| `grading/errors.ts`                       | Error classes and `formatFriendlyErrorMessage`                          |
| `providers/deepseek.ts`, `providers/gemini.ts` | The provider calls                                                 |

## Storage

`storage.ts` keeps all grades in `data/revisions.json` (relative to the working directory). The server creates
`data/` and an empty file at startup. A regrade of the same Valkolakki task replaces the earlier grade.

- A file that isn't valid JSON (for example a merge-conflict marker) is never read as "no grades" and never written
  over: `GET /api/revisions` answers `500` with a message that names the file and says whether a backup exists.
- Each save writes a temp file and renames it into place, after copying the previous good file to
  `data/revisions.json.bak`. Saves and deletes run one at a time.

## Layout

`index.ts` loads `.env`, creates the app (`app.ts`: security checks, `routes/*.ts`, JSON errors) and adds Vite (dev)
or `dist/` (production). `routes/parseTypedAnswerBody.ts` validates the grading request.

## Running

- `npm run dev`: `tsx server/index.ts`, with the app served through Vite middleware.
- `npm run build && npm start`: bundles the server to `dist/server.cjs` with esbuild and serves the built app.
- Keys come from `.env` (see `.env.example`): `DEEPSEEK_API_KEY`, `GEMINI_API_KEY`, and optionally `EXTENSION_ID`.
