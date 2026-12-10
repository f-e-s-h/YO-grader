# server: the YO Grader API

An Express server that grades one typed answer at a time and stores the grades. It listens on `127.0.0.1:3000` only.

## Routes

| Route                                    | What                                                                       |
| ---------------------------------------- | -------------------------------------------------------------------------- |
| `GET /api/health`                        | `{ status: 'ok', timestamp }`                                              |
| `POST /api/grade-answer`                 | Validates the answer, starts a grading job, replies `202 { jobId }`        |
| `GET /api/grade-answer/status/:jobId`    | `processing`, `completed` (with the revision) or `failed` (with an error)  |
| `GET /api/revisions`                     | All saved grades, newest first, with skill tags normalized                 |
| `DELETE /api/revisions/:id`              | Deletes one grade                                                          |

Requests with an `Origin` header are accepted only from `http://localhost:3000`, `http://127.0.0.1:3000` and
`chrome-extension://` origins. Grading jobs live in memory for 2 hours.

## Grading

`gradingService.gradeTypedAnswer` builds the prompts (`prompts/loader.ts`), then tries the models in order: DeepSeek
(when `DEEPSEEK_API_KEY` is set; Pro for text, Flash when there are images) and then the Gemini models (when
`GEMINI_API_KEY` is set). Each call is retried on overload; the reply is parsed with `robustJsonParse` and turned into
a `RevisionGradingResult` by `toGradingResult`, with skill tags canonicalized through `@domain/skills`.

## Storage

`storage.ts` keeps all grades in `data/revisions.json` (relative to the working directory). It creates `data/` and an
empty file on first start. A regrade of the same Valkolakki task replaces the earlier grade.

## Running

- `npm run dev`: `tsx server/index.ts`, with the app served through Vite middleware.
- `npm run build && npm start`: bundles the server to `dist/server.cjs` with esbuild and serves the built app.
- Keys come from `.env` (see `.env.example`).
