# YO Grader

Practice grader for the Finnish matriculation examination (long mathematics and physics).
You upload the official assessment criteria (HVP, "Hyvän vastauksen piirteet") and your answers;
the app estimates the score per task, explains where points were lost, gives stepwise hints and
tracks skills over time.

This is practice grading, not an official YTL assessment.

## Run it

```bash
npm install
```

```bash
cp .env.example .env
```

Put your DeepSeek key in `.env` as `DEEPSEEK_API_KEY`, then:

```bash
npm run dev
```

The app is at http://localhost:3000. For production use `npm run build` and `npm start`.

In Google AI Studio, add `DEEPSEEK_API_KEY` in the Secrets panel. Without it the app uses
`GEMINI_API_KEY` and the original Gemini pipeline. Keys are only read from the environment and
are never logged or stored.

## How grading works (DeepSeek)

1. **Pages to images.** Every PDF is treated as a scan. Each page is rendered to an image and cut
   into two overlapping halves, because the DeepSeek API downsizes every image to about
   1300×1300 pixels; halves keep small print and handwriting legible.
2. **Images to text.** `deepseek-flash` reads each page (math as LaTeX, figures described). The
   text is stored in `data/cache/` under the file's SHA-256, so an HVP is read once and reused for
   later gradings, revision grading, hints and mistake review.
3. **Grading.** The model gets the HVP text, the transcription of your answers and the page
   images of your answers, and returns points per scoring item as JSON.
4. **Checks in code.** The task score is the sum of its scoring items plus adjustments, limited to
   the task maximum; section quotas ("best 5 of 6") and the exam total are computed in code. Each
   exam is graded twice independently; a task is marked "check by hand" when the runs differ by
   more than one point, the arithmetic does not add up, or the model reports low confidence.

Feedback is written in Finnish; set `FEEDBACK_LANGUAGE=en` for English. All settings are listed in
`.env.example`.

## Checking accuracy

```bash
npm run eval -- --repeats 5
```

grades every case in `eval/cases/` several times and reports the error against the scores you
know to be right and the spread between repeats. Add your own cases (an HVP, a submission and the
real scores) as described at the top of `scripts/eval.ts`; `eval/cases/sample-math` is a small
synthetic example. Run the same cases on Gemini with `LLM_PROVIDER=gemini npm run eval`.

## Tests

```bash
npm test
```

```bash
npm run lint
```

## Layout

- `server.ts`: HTTP routes and background jobs.
- `server/aiService.ts`: picks the provider.
- `server/llm/`: provider interface and the DeepSeek adapter.
- `server/ingest/`: PDF and photo to page images, cached transcription.
- `server/pipeline/`: grading, revision, hints, mistake review and exam catalogue on DeepSeek.
- `server/geminiService.ts`, `server/gradingPrompts.ts`: the original Gemini pipeline and the YTL
  assessment principles shared by both.
- `src/`: React UI; `src/utils/` holds the exam structure and scoring rules.
