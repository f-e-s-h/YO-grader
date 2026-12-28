# YO Grader for Valkolakki (browser extension)

This extension grades answers you type in [Valkolakki.com](https://valkolakki.com) practice exams against that task's
*hyvän vastauksen piirteet* (HVP). The grading itself runs on your own YO Grader server.

When you open a task's **Hyvän vastauksen piirteet** in a math (pitkä or lyhyt), physics or chemistry exam, a
**"Arvioi YO Graderilla"** button appears below the HVP. Click it to see:
- the points,
- a checklist of the HVP criteria (✔ / ½ / ✘ with points),
- what was correct, where points were lost, and the model approach, with **bold**, *italics*, lists and formulas
  shown as formatted text,
- which model graded it (for example "Arvioija: DeepSeek · deepseek-v4-pro · 23 s"),
- an **Avaa YO Graderissa ↗ / Open in YO Grader ↗** link that opens this grade in the YO Grader app in a new tab.

The criteria are open; the other sections (what was correct, points lost, model approach…) are collapsed. Click a
heading, or Tab to it and press Enter or Space, to open or close it.

Each grade is also saved to YO Grader, where it shows up on the Answers page (grouped by exam) and in Skills. Grading a task again replaces its earlier grade.

## Set up (once)

1. Start YO Grader and add your DeepSeek key on its **Asennus** (Setup) page, <http://localhost:3000/#/setup>.
2. Build the extension: `npm run build:extension`. This writes `extension/dist/`.
3. In Chrome (or Edge), go to `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked**, and pick
   the `extension/dist` folder. The card shows the ID `oogelnpgkehpmjjmddlbbibeknfimnoh`.
4. Open the extension's options and click **Testaa yhteys / Test connection**. It shows the YO Grader version and
   whether the DeepSeek key is set. It never shows the key itself.

### The extension ID

The ID is pinned by the `key` in `manifest.json` (the extension's RSA public key), so it is the same on every
computer and stays the same when you reload or move the folder. Without the `key`, Chrome would derive the ID from
the folder path and `EXTENSION_ID` would break whenever the folder moved.

The matching private key is not in the repository. It is only needed to pack a `.crx` for distribution, which YO
Grader doesn't do; loading the unpacked folder needs only the public key. To pin a different ID, generate a new key
pair, put the base64 DER public key in `manifest.json` as `key`, and update the ID here and in
`test/restore.test.ts`:

```
openssl genrsa -out yo-grader-extension.pem 2048
openssl rsa -in yo-grader-extension.pem -pubout -outform DER | base64 -w0
```

The server accepts only this ID by default (L11), so `EXTENSION_ID` in its `.env` stays empty. Set it only after changing
the `key`: to the new ID, or to `*` to accept any extension.

## Use

1. Start YO Grader: `Start YO Grader.bat` in the Windows package, `npm run dev` in a git checkout (serves
   `http://localhost:3000`). If the server doesn't answer, the panel and the options show the step for your install, or
   both until the extension has reached the server once.
2. Open an exam on valkolakki.com, write your answer, and open the task's *Hyvän vastauksen piirteet*.
3. Click **Arvioi YO Graderilla**. Grading takes roughly 10–60 s.
   - **Peruuta / Cancel** stops waiting. If the answer was already sent, the server may still finish the grade and
     save it in YO Grader (it then shows up on the Answers page).
   - Pasted screenshots are shrunk before sending (at most 1600 px on the long side, WebP, under about 1.5 MB each).
   - At most 8 screenshots are sent. If some couldn't be loaded or were over the limit, the grade says so: **1 kuva jäi
     pois arvioinnista / 1 image was left out of this grade**. Grade again to retry one that didn't load.

4. Something wrong with a grade? **Ilmoita ongelmasta / Report a problem** under the result (or under an error)
   saves your note with the grade's debug info to `data/bug-reports.txt` on the server and copies it.

The extension's options (right-click its icon → Options, or the Details page in `chrome://extensions`) set:
- the server address,
- the language (suomi / English) of the feedback, the panel and the Options page itself. Saving it switches panels
  that are already open; no page reload is needed. The next grade's feedback comes in the new language.

**The colours follow Valkolakki.** The grading panel takes its background, text, lines and grade button from the theme
picked in Valkolakki's own menu (**Teematin**), and changes with it while it is open. The text is made lighter or
darker where a theme's own shade would be hard to read. If Valkolakki's theme can't be read, the panel uses the colour
picked in YO Grader, light or dark like the page.

**Motion follows the app.** It is picked in YO Grader's **Ulkoasu / Appearance** panel, with the app's colours, which
the Options page uses (light or dark like the browser). While the app is open in the same browser, `appLook.js` (a
content script for `localhost`) saves both to the extension's settings, and open grading panels change at once. With all
motion, a new grade's point blocks land one by one, criterion by criterion, and the score pops;
a grade shown again fills quickly. The system's Reduce motion setting always turns it off.

The panel is built like the YO Grader app: Finlandica, neutral ink, the score as a number and point blocks (one square per
point, grouped by HVP criterion), and the theme's bright colour only on the grade button. While a grade runs, the task's points
wait as empty blocks breathing in a wave. Finlandica is embedded in the scripts (`src/fontData.ts`, SIL OFL 1.1, see
`fonts/OFL.txt`) and registered with the FontFace API under its own name, so it needs no web-accessible file and
never touches Valkolakki's fonts; where that fails the panel uses the system font.

## How it works

- `src/extract.ts`: reads the task text, your answer and the HVP from Valkolakki's exam page, which uses YTL's
  exam-engine markup.
  - Equations become `$LaTeX$`, read from the equation image's `data-latex`, else its `alt`, else the `latex=` in its
    `src` (Valkolakki often leaves `data-latex` empty). If an equation still can't be read, the answer isn't sent: the
    panel says so, with "Report a problem" under it.
  - Pasted screenshots are sent along as images.
  - All page selectors are in `SELECTORS`.
- `src/content.ts`: adds the panel when an HVP is opened and removes it when the HVP is closed. It shows the last
  grade again when you reopen the same HVP. After a browser restart (when the session cache is empty) it asks the
  server for the newest saved grade of the task (`GET /api/revisions/by-task`, in `src/restore.ts`). The grade is
  marked "Vastausta on muutettu tämän arvion jälkeen" if your answer on the page differs from the one that was
  graded (or if the grade is older than YO Grader 0.2 and has no saved answer to compare with).
  With two or more answered tasks open, the topmost panel can grade them all, one after another (X7).
- `src/images.ts`: shrinks pasted screenshots before sending, with the size and quality decisions in
  `src/imagePlan.ts`. It also counts the ones left out. After a restart the count comes from the saved grade: the
  `[kuva N]` marks in its answer minus its `imageCount` (`skippedImages` in `src/restore.ts`).
- `src/startHint.ts`: remembers `installKind` from the last `/api/health` in `chrome.storage.local` and gives the
  matching start step.
- `src/background.ts`: forwards requests to the YO Grader server (`POST /api/grade-answer`, then polls
  `/api/grade-answer/status/:jobId`; `/api/revisions/by-task?examKey=…&questionId=…` to restore a grade;
  `POST /api/task-index` with the tasks of an exam when it is opened, open or not; `/api/health`; `POST /api/bug-report` for
  Report a problem). Any other path is refused (`ALLOWED_API_PATH` in `src/messages.ts`).

- `src/selfUpdate.ts` (T11): in the portable YO Grader, the extension updates with the app. When `/api/health`
  reports a newer `extensionVersion` (the `manifest.json` in the YO Grader folder) than the running one, the service
  worker calls `chrome.runtime.reload()`, which re-reads the unpacked files. It waits until no grade has run for 60 s
  and reloads at most once per version. A Valkolakki tab that was open before the reload says **YO Grader päivittyi.
  Lataa tämä sivu uudelleen (F5)** when you grade; reload the tab. If the extension is still older afterwards, Chrome
  loads it from another folder, and **Testaa yhteys** on the Options page says so.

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
| `manifest.json`        | Manifest V3. Its `version` is bumped by infra between rounds, not by this lane. `key` pins the extension ID (see above). |
| `options.html`, `src/options.ts` | Options page: server address and language, in the app's colours; labels in fi/en (`TEXT` in `options.ts`); "Test connection" shows the server version and whether the DeepSeek key is set (`HealthResponse`) |
| `src/extract.ts`       | Reads the exam page; every page selector is in `SELECTORS`                                |
| `src/content.ts`       | Button and panel lifecycle, sending the answer, polling, Cancel, live language and look switch (`chrome.storage.onChanged`) |
| `src/appLook.ts`       | Content script on the app's own page (`http://localhost/*`, `http://127.0.0.1/*`): saves the colour and motion from `<html data-yo-look>` to the settings. Does nothing on a local page without a valid one |
| `src/pageTheme.ts`     | What the exam page looks like: `readThemeColours()` (Valkolakki's `--color-…` variables) and `isOnDarkPage(element)` (from the background it shows, for a page without them) |
| `src/valkolakkiTheme.ts` | Pure: `themePalette(theme)`, the panel's palette from those colours, or null when they can't be used |
| `src/panel.ts`         | The result panel with collapsible `<details>` sections, rich text built with DOM APIs from `@domain/richText`'s `parseRichText`, the model footer and the "Open in YO Grader" link (uses `@domain/grades`, `@contract/types`); the score's point blocks (`@domain/pointBlocks`), the waiting wave and the landing |
| `src/landing.ts`       | Pure: motion levels (`effectiveMotion`, `landingMode`) and the landing's block delays (`landing`, `LANDING_TIMING`), the same timing as the app |
| `src/font.ts`, `src/fontData.ts`, `fonts/` | Finlandica for the panel and Options: `registerFont` adds it from the embedded bytes; `scripts/embed-font.mjs` regenerates `fontData.ts` from `fonts/` |
| `src/taskIndex.ts`     | T28: sends an opened exam's tasks to the server once, for the app's daily sheet |
| `src/restore.ts`       | Restoring a grade from the server: the by-task path, the stale check, reading the answer (node tests in `test/restore.test.ts`) |
| `src/images.ts`        | Loads pasted screenshots and shrinks them (createImageBitmap + OffscreenCanvas)            |
| `src/imagePlan.ts`     | Pure size and quality decisions for shrinking (node tests in `test/imagePlan.test.ts`)    |
| `icons/`               | `icon.svg` and the 16/32/48/128 px PNGs; re-render the PNGs with `node extension/scripts/render-icons.mjs` |
| `src/background.ts`    | Service worker: forwards API calls to the server (only paths matching `ALLOWED_API_PATH`) and runs the self-update check |
| `src/selfUpdate.ts`    | T11: `decideReload` (pure) and `checkForUpdatedFiles`: reloads the extension when the YO Grader folder has a newer version (node tests in `test/selfUpdate.test.ts`) |
| `src/startHint.ts`     | X4: the start step for this install, from the `installKind` remembered in `chrome.storage.local` (node tests in `test/startHint.test.ts`) |
| `src/messages.ts`      | Message and settings types shared by the scripts                                          |
| `build.mjs`            | esbuild bundle into `dist/` (`npm run build:extension`), copies the manifest, Options page and icons; resolves the `@domain` / `@contract` aliases from the root `tsconfig.json` |
| `test/`                | `npm run test:extension`: `extract.test.ts` (selectors on saved pages), `content.test.ts` (the content script and Options page in Chromium with a fake `chrome`), `imagePlan.test.ts`, `landing.test.ts`, `look.test.ts` (the look from the app, light and dark pages; in Chromium), `valkolakkiTheme.test.ts` (all seven themes, from `fixtures/themes.ts`), `restore.test.ts`, `selfUpdate.test.ts` and `startHint.test.ts` (node) |
