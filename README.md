<div align="center">

# YO Grader

**Grades the answers you type on Valkolakki.com against each task's official grading criteria, and tracks your skills.**

For practising the Finnish matriculation exam (ylioppilaskoe): long and short math, physics and chemistry.

![React 19](https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=white)
![Vite 6](https://img.shields.io/badge/Vite-6-646cff?logo=vite&logoColor=white)
![DeepSeek or Google Gemini](https://img.shields.io/badge/AI-DeepSeek_or_Gemini-4d6bfe)
![Node.js 20+](https://img.shields.io/badge/Node.js-20%2B-339933?logo=nodedotjs&logoColor=white)

<img src="docs/images/answers.webp" alt="The Answers page: graded Valkolakki tasks grouped by exam, with points per task and per exam" width="820">

</div>

On [Valkolakki.com](https://valkolakki.com) you can take past YO exams in the browser and open each task's
**hyvän vastauksen piirteet** (HVP, the official description of a good answer). YO Grader adds an
**Arvioi YO Graderilla** button under that HVP. It grades the answer you just typed against the HVP and shows the
points, a ✔ / ½ / ✘ checklist of the HVP's criteria, and what to fix. Every grade is saved in the YO Grader app on
your own computer, grouped by exam, and adds up to a picture of which skills keep costing you points.

> [!NOTE]
> YO Grader is a practice tool. Its scores are estimates to learn from, not official grades.

## Contents

- [How it fits together](#how-it-fits-together)
- [Quick start](#quick-start)
- [Tutorials](#tutorials)
  1. [Grade an answer on Valkolakki](#1-grade-an-answer-on-valkolakki)
  2. [Review your answers](#2-review-your-answers)
  3. [Track your skills](#3-track-your-skills)
- [How grading works](#how-grading-works)
- [Your data and privacy](#your-data-and-privacy)
- [Sharing with friends](#sharing-with-friends)
- [Troubleshooting](#troubleshooting)
- [Project structure and scripts](#project-structure-and-scripts)
- [Disclaimer](#disclaimer)

## How it fits together

```mermaid
flowchart LR
    V["Valkolakki exam page<br/>your answer + the HVP"] -->|"Arvioi YO Graderilla"| E["Browser extension<br/>reads the task, answer and HVP"]
    E -->|"localhost:3000"| S["YO Grader app<br/>grades with DeepSeek or Gemini, saves the grade"]
    S --> E
    S --> A["Answers page<br/>grades by exam"]
    S --> K["Skills page<br/>strengths and weaknesses"]
```

| Part | What it does |
|---|---|
| **Browser extension** (Chrome or Edge) | Puts the grade button and result panel under each HVP on Valkolakki. It only reads the page. |
| **YO Grader app** (runs on your computer) | Grades each answer with DeepSeek or Google Gemini, saves it, and shows the **Answers** and **Skills** pages at <http://localhost:3000>. |

Both are needed: the extension sends each answer to the app, and the app does the grading.

## Quick start

You need about 15 minutes. No programming knowledge is needed: you only copy and paste a few commands into a
terminal (**Terminal** on macOS, **PowerShell** on Windows).

### 1. Install Node.js

Download the **LTS** version from [nodejs.org](https://nodejs.org) and install it. Version 20 or newer works.
Check that it worked:

```bash
node -v
```

It should print something like `v22.x.x`.

### 2. Get the code

```bash
git clone https://github.com/f-e-s-h/YO-grader.git
cd YO-grader
npm install
```

The repository is private. If you are a friend trying it out, ask for access first. Without `git`, use the green
**Code → Download ZIP** button on GitHub, unzip the folder and run `npm install` inside it.

### 3. Add your AI API key

YO Grader grades answers with DeepSeek or Google's Gemini, so it needs an API key for at least one of them. With
both, DeepSeek grades and Gemini steps in when DeepSeek fails.

1. Get a key:
   - **DeepSeek:** go to the [DeepSeek platform](https://platform.deepseek.com/api_keys), sign in, click
     **Create new API key** and copy it. DeepSeek is prepaid, so add some balance under **Top up**.
   - **Gemini:** go to [Google AI Studio](https://aistudio.google.com/apikey), sign in with a Google account, click
     **Create API key** and copy it.
2. In the `YO-grader` folder, make your own settings file from the example:

   ```bash
   # macOS / Linux
   cp .env.example .env
   ```
   ```powershell
   # Windows (PowerShell)
   Copy-Item .env.example .env
   ```

3. Open `.env` in any text editor and paste your key (or both) between the quotes:

   ```ini
   DEEPSEEK_API_KEY="paste-your-deepseek-key-here"
   GEMINI_API_KEY="paste-your-gemini-key-here"
   ```

   When the app starts, its terminal says which one grades, for example `Grading with DeepSeek, Gemini as backup.`

   `.env` is never committed to git, so your key stays on your computer.

### 4. Start the app

```bash
npm run dev
```

Open **<http://localhost:3000>**. The Answers page is empty until you grade something. Keep this terminal open while
you practise; to stop the app, press `Ctrl + C`.

### 5. Install the extension

In a second terminal, in the same folder:

```bash
npm run build:extension
```

Then in Chrome (or Edge) go to `chrome://extensions`, turn on **Developer mode** (top right), click
**Load unpacked** and choose the `extension/dist` folder. That's it: open an exam on Valkolakki and follow tutorial 1.

## Tutorials

### 1. Grade an answer on Valkolakki

1. Make sure the app is running (`npm run dev`).
2. On [Valkolakki.com](https://valkolakki.com), open a long math, short math, physics or chemistry exam and click
   **Katso tai harjoittele koe**.
3. Write your answer. Equations from the equation editor and pasted screenshots (for example GeoGebra or Ketcher)
   are included.
4. Open the task's **Hyvän vastauksen piirteet**. The **Arvioi YO Graderilla** button appears under it.
5. Click it. Grading takes about 10–60 seconds.

<img src="docs/images/valkolakki-extension.webp" alt="The YO Grader panel under a Valkolakki physics task: 1 / 4 points with an HVP criteria checklist" width="440">

The panel shows:

- **the points**, for example *1 / 4 p.*, and how sure the grader is;
- **Pisteytys HVP:n mukaan**: each HVP criterion with ✔ (met), ½ (partly) or ✘ (missed) and its points;
- **Oikein**, **Pistemenetykset** and **Mallivastauksen idea**: what was right, where points went, and the model
  approach.

Improved your answer? Click **Arvioi uudelleen** to grade it again. The new grade replaces the old one in the app.
If you close and reopen the HVP, the last grade is shown again, marked if you've changed the answer since.

To change the feedback language (suomi / English), right-click the extension's icon and choose **Options**.

> [!TIP]
> After you pull new code, run `npm run build:extension` again and click the reload ↻ icon on the extension in
> `chrome://extensions`.

### 2. Review your answers

Open **Answers** at <http://localhost:3000>. New grades appear when you switch back to the tab.

- Grades are **grouped by exam**. Each exam shows how many tasks you've graded and their points added up, for
  example *6 / 11 p*.
- **Open on Valkolakki ↗** takes you back to that exam, to try a task again.
- Click a task to see the whole grade: the HVP checklist, what was correct, points lost and why, the model approach,
  other accepted methods, and the skills the task counted towards.
- **Delete** removes a grade, for example a test click. It then stops counting in Skills.

<img src="docs/images/grade-detail.webp" alt="One graded task: the HVP criteria checklist with points, what is correct, points lost, and the model approach" width="820">

### 3. Track your skills

**Skills** turns every graded task into one table of skills, for example *Electricity*, *Stoichiometry* or
*Algebra*.

- Filter by **All Subjects / Math / Physics / Chemistry**. Short math counts as Math.
- The cards at the top count **mastered** skills (70 % or more over at least 3 tasks) and **priority focus** skills
  (under 65 % over at least 2 tasks).
- **Evidence** and **Confidence** show how many graded tasks a number is based on. A low percentage from one or two
  tasks isn't a real weakness yet.
- Click a row to see the exact tasks behind that skill.

<img src="docs/images/skills.webp" alt="The Skills table with performance, evidence and confidence, one row opened to show its tasks" width="820">

<sub>The screenshots of the app use example grades.</sub>

## How grading works

- **The HVP is the rubric.** The extension sends the task text, your answer (equations as LaTeX), up to 8 pasted
  screenshots, and the HVP version you have open (*Alustavat* or *Lopulliset*). The grader follows that HVP's points
  split, criterion by criterion.
- **Subject rules.** Each subject has its own grading instructions, for example justified steps and exact answers
  in math, units and significant figures in physics, and balanced reaction equations with states of matter in
  chemistry.
- **Which model grades.** With a DeepSeek key, text answers go to DeepSeek V4 Pro. Answers with pasted screenshots
  go to DeepSeek V4.1 Flash, because Pro can't see images. With only a Gemini key, Gemini Flash grades everything.
- **Careful, repeatable output.** The model answers at a low temperature and must return structured data, so every
  grade has points, criteria, feedback and skills in the same form.
- **Retries.** If the AI service is busy, the app retries automatically, then falls back to the next model: DeepSeek
  Pro → DeepSeek Flash → the Gemini models (when you have a Gemini key) before it gives up.
- **Confidence.** Every grade says how sure the grader is. Treat low-confidence grades as a second opinion and check
  them against the HVP yourself.

Real YO grades come from your teacher's first marking and YTL's censors. YO Grader only estimates them, and can be
wrong.

## Your data and privacy

- **Stored on your computer.** Grades are saved in `data/revisions.json`, the latest grade for each task. There is
  no account and no database.
- **Sent to DeepSeek or Google.** Each answer, its task text and the HVP go to whichever API grades it. DeepSeek
  stores what you send on servers in China. On Gemini's free tier, Google may use what you send to improve its
  products.
- **Reachable only from your computer.** The app listens on `127.0.0.1` only, and its API only answers its own page
  and the extension. Other devices on your network, and other websites open in your browser, can't use it or your
  key.
- **Your key stays local** in `.env`, which git ignores.
- **Valkolakki is only read.** The extension never changes your answers or calls Valkolakki's own API. Valkolakki
  deletes practice answers after a while, so the grades in YO Grader are the copy you keep.

> [!IMPORTANT]
> `data/` is no longer tracked by git, so your grades never end up in a commit. If you cloned YO Grader before this
> change, copy `data/revisions.json` somewhere safe before you pull it: pulling the change deletes the tracked copy.
> If you forgot but had committed your grades, find the last commit that has them with
> `git log -- data/revisions.json` and restore it with `git show <commit>:data/revisions.json > data/revisions.json`.
> To keep a backup from now on, copy `data/revisions.json` now and then.

## Sharing with friends

There are no accounts or logins, on purpose: each person runs their own copy with their own API key, and their
grades stay on their own computer. To share, give a friend access to the repository and point them to the
[Quick start](#quick-start).

## Troubleshooting

<details>
<summary><b>"No AI API key is set", or a key "is missing or invalid"</b></summary>

- Check that the file is called exactly `.env` (not `.env.txt`) and sits in the `YO-grader` folder next to
  `package.json`.
- Check that the line reads `DEEPSEEK_API_KEY="your-key"` (or `GEMINI_API_KEY="your-key"`) with your real key
  between the quotes.
- Restart the app (`Ctrl + C`, then `npm run dev`). The key is only read at startup.
</details>

<details>
<summary><b>"Your DeepSeek balance has run out (402)"</b></summary>

DeepSeek is prepaid. Top up on the [DeepSeek platform](https://platform.deepseek.com/top_up), then click
**Arvioi uudelleen**. With a Gemini key in `.env` as well, Gemini grades in the meantime.
</details>

<details>
<summary><b>"High demand (503)" or "rate limit was reached"</b></summary>

The AI service is busy, or you've used your quota for now. The app has already retried. Wait a minute or two and click
**Arvioi uudelleen**.
</details>

<details>
<summary><b>The button doesn't appear on Valkolakki</b></summary>

- Open the task's **Hyvän vastauksen piirteet**. The button appears under it, not before.
- Check the subject. Only long math, short math, physics and chemistry are supported.
- The task needs a text answer box. Multiple-choice tasks don't get a button.
- Reload the Valkolakki page. If you rebuilt the extension, also click reload ↻ on it in `chrome://extensions`.
- Valkolakki may have changed its page. Run `npm run test:extension` and see [`extension/README.md`](extension/README.md).
</details>

<details>
<summary><b>The panel says the YO Grader server is not responding</b></summary>

Start the app with `npm run dev` and keep that terminal open. The extension's **Options** page has a
**Testaa yhteys** (test connection) button. The app only accepts connections from the same computer, so the
browser must run on the computer where the app runs.
</details>

<details>
<summary><b><code>npm run dev</code> fails with "address already in use" (port 3000)</b></summary>

Something else is using port 3000, often another YO Grader still running in a different terminal. Close that
terminal, or stop the other program, and start again.
</details>

<details>
<summary><b>A grade looks wrong</b></summary>

Check the grade's confidence and its HVP checklist. Common causes are an answer that relies on a screenshot the
grader couldn't read, or the preliminary (*Alustavat*) HVP being open instead of the final one. Switch to
*Lopulliset* if it exists and grade again.
</details>

## Project structure and scripts

```text
YO-grader/
├── app/                      React app (Vite root, with its index.html)
│   ├── components/           AnswersView, GradeDetail, SkillsView, Navigation, LatexText
│   └── utils/                App-only helpers (score badge colours)
├── server/
│   ├── index.ts              Express server: grading API and the app (127.0.0.1:3000)
│   ├── gradingService.ts     Grades one answer: picks the models, retries, falls back, cleans up the JSON
│   ├── deepseekService.ts    Calls DeepSeek (Pro for text, Flash for screenshots)
│   ├── geminiService.ts      Calls Gemini
│   └── storage.ts            Reads and writes data/revisions.json (one grade per task)
├── prompts/                  Grading instructions: one .md file per text block, read by loader.ts
├── shared/
│   ├── contract/             Types shared by the app, the server and the extension
│   └── domain/               Pure logic: skill lists and matching per subject, skill statistics,
│                             grouping by exam, LaTeX parsing
├── extension/                Valkolakki browser extension and its build script (see extension/README.md)
├── tools/                    Repository tooling (lane check, test helpers)
├── data/                     Your grades (JSON, created on first start, not tracked by git)
└── docs/                     Screenshots for this README, and the improvement plan
```

| Command | What it does |
|---|---|
| `npm run dev` | Starts the app at <http://localhost:3000>. |
| `npm run build` | Builds the app for production into `dist/`. |
| `npm start` | Runs the production build (after `npm run build`). |
| `npm run clean` | Deletes the build output (`dist/` and `extension/dist/`). |
| `npm run lint` | Type-checks the whole project. |
| `npm run build:extension` | Builds the browser extension into `extension/dist/`. |
| `npm run test:extension` | Tests the extension's page reading on saved Valkolakki pages (needs Playwright's Chromium: `npx playwright install chromium`). |
| `npm test` | Runs the unit tests (`**/*.test.ts` in `app/`, `server/`, `shared/` and `prompts/`). |
| `npm run format` | Formats the code with Prettier (`npm run format:check` only checks). |
| `npm run verify` | Runs every check in order: format, types, unit tests, both builds and the extension tests. |

## Disclaimer

YO Grader is an independent study project. It is not affiliated with or endorsed by the Matriculation Examination
Board (Ylioppilastutkintolautakunta, YTL) or Valkolakki. Exam tasks and HVPs belong to their publishers; YO Grader
only reads them from the page you have open, to grade your own practice answers.
