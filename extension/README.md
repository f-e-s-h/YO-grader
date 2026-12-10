# YO Grader for Valkolakki (browser extension)

This extension grades answers you type in [Valkolakki.com](https://valkolakki.com) practice exams against that task's
*hyvän vastauksen piirteet* (HVP). The grading itself runs on your own YO Grader server.

When you open a task's **Hyvän vastauksen piirteet** in a math (pitkä or lyhyt), physics or chemistry exam, a
**"Arvioi YO Graderilla"** button appears below the HVP. Click it to see:
- the points,
- a checklist of the HVP criteria (✔ / ½ / ✘ with points),
- what was correct, where points were lost, and the model approach.

The criteria are open; the other sections (what was correct, points lost, model approach…) are collapsed. Click a
heading, or Tab to it and press Enter or Space, to open or close it.

Each grade is also saved to YO Grader, where it shows up on the Answers page (grouped by exam) and in Skills. Grading a task again replaces its earlier grade.

## Set up (once)

1. In the YO Grader folder, put your DeepSeek or Gemini key in `.env` (`DEEPSEEK_API_KEY=...` or `GEMINI_API_KEY=...`).
2. Build the extension: `npm run build:extension`. This writes `extension/dist/`.
3. In Chrome (or Edge), go to `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked**, and pick
   the `extension/dist` folder.

## Use

1. Start YO Grader: `npm run dev` (serves `http://localhost:3000`).
2. Open an exam on valkolakki.com, write your answer, and open the task's *Hyvän vastauksen piirteet*.
3. Click **Arvioi YO Graderilla**. Grading takes roughly 10–60 s.
   - **Peruuta / Cancel** stops waiting. If the answer was already sent, the server may still finish the grade and
     save it in YO Grader (it then shows up on the Answers page).
   - Pasted screenshots are shrunk before sending (at most 1600 px on the long side, WebP, under about 1.5 MB each).

The extension's options (right-click its icon → Options, or the Details page in `chrome://extensions`) set:
- the server address,
- the language (suomi / English) of the feedback, the panel and the Options page itself. Saving it switches panels
  that are already open; no page reload is needed. The next grade's feedback comes in the new language.

## How it works

- `src/extract.ts`: reads the task text, your answer and the HVP from Valkolakki's exam page, which uses YTL's
  exam-engine markup.
  - Equations become `$LaTeX$`.
  - Pasted screenshots are sent along as images.
  - All page selectors are in `SELECTORS`.
- `src/content.ts`: adds the panel when an HVP is opened and removes it when the HVP is closed. It shows the last
  grade again when you reopen the same HVP.
- `src/images.ts`: shrinks pasted screenshots before sending, with the size and quality decisions in
  `src/imagePlan.ts`.
- `src/background.ts`: forwards requests to the YO Grader server (`POST /api/grade-answer`, then polls
  `/api/grade-answer/status/:jobId`).

The extension only reads the page. It never calls Valkolakki's own API or changes your answers.

## When Valkolakki changes its page

Run `npm run test:extension`. The tests run `extract.ts` (and the whole content script) in Chromium on saved exam fragments
(`test/fixtures/*.html`), so a failing test points at the selector that broke. Playwright is a devDependency; install
its Chromium once with `npx playwright install chromium`.

To refresh a fixture:
1. Open the exam.
2. Type an answer and open the HVP.
3. Save the task's `.e-exam-question` element together with the exam heading.

## Development

| Path                   | What                                                                                     |
| ---------------------- | ---------------------------------------------------------------------------------------- |
| `manifest.json`        | Manifest V3. Its `version` is bumped by infra between rounds, not by this lane.           |
| `options.html`, `src/options.ts` | Options page: server address and language; labels in fi/en (`TEXT` in `options.ts`) |
| `src/extract.ts`       | Reads the exam page; every page selector is in `SELECTORS`                                |
| `src/content.ts`       | Button and panel lifecycle, sending the answer, polling, Cancel, live language switch (`chrome.storage.onChanged`) |
| `src/panel.ts`         | The result panel with collapsible `<details>` sections (uses `@domain/latexSegments`, `@domain/grades`, `@contract/types`) |
| `src/images.ts`        | Loads pasted screenshots and shrinks them (createImageBitmap + OffscreenCanvas)            |
| `src/imagePlan.ts`     | Pure size and quality decisions for shrinking (node tests in `test/imagePlan.test.ts`)    |
| `icons/`               | `icon.svg` and the 16/32/48/128 px PNGs; re-render the PNGs with `node extension/scripts/render-icons.mjs` |
| `src/background.ts`    | Service worker: forwards API calls to the server (only paths matching `ALLOWED_API_PATH`) |
| `src/messages.ts`      | Message and settings types shared by the scripts                                          |
| `build.mjs`            | esbuild bundle into `dist/` (`npm run build:extension`), copies the manifest, Options page and icons; resolves the `@domain` / `@contract` aliases from the root `tsconfig.json` |
| `test/`                | `npm run test:extension`: `extract.test.ts` (selectors on saved pages), `content.test.ts` (the content script and Options page in Chromium with a fake `chrome`), `imagePlan.test.ts` (node) |
