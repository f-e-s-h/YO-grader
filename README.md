<div align="center">

# YO Grader

**Practice grading for the Finnish matriculation exam (ylioppilaskoe), marked against YTL's own grading criteria.**

Grade a whole past exam, redo a single task, get hints without spoilers, and see which skills to practise next.

![React 19](https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=white)
![Vite 6](https://img.shields.io/badge/Vite-6-646cff?logo=vite&logoColor=white)
![Tailwind CSS 4](https://img.shields.io/badge/Tailwind_CSS-4-38bdf8?logo=tailwindcss&logoColor=white)
![Google Gemini](https://img.shields.io/badge/AI-Google_Gemini-4285f4?logo=googlegemini&logoColor=white)
![Node.js 20+](https://img.shields.io/badge/Node.js-20%2B-339933?logo=nodedotjs&logoColor=white)

<img src="docs/images/exam-result.webp" alt="A graded long math exam: 77 / 120 points, with each task's points, deductions and skills" width="820">

</div>

YO Grader reads your answers to an old YO exam and marks them task by task, the way a YTL censor would, against that
exam's **hyvän vastauksen piirteet** (HVP, the official description of a good answer). You see where each point
went, why points were lost, and which skills keep costing you points. It runs on your own computer and uses Google
Gemini to read and grade the answers.

> [!NOTE]
> YO Grader is a practice tool. Its scores are estimates to learn from, not official grades.

## Contents

- [What it does](#what-it-does)
- [Quick start](#quick-start)
- [Tutorials](#tutorials)
  1. [Grade a full exam](#1-grade-a-full-exam)
  2. [Redo a problem (Problem Revision)](#2-redo-a-problem-problem-revision)
  3. [Get unstuck with the Hint Ladder](#3-get-unstuck-with-the-hint-ladder)
  4. [Find the right tasks to practise (Recommender)](#4-find-the-right-tasks-to-practise-recommender)
  5. [Track your skills over time](#5-track-your-skills-over-time)
  6. [Grade answers on Valkolakki.com (browser extension)](#6-grade-answers-on-valkolakkicom-browser-extension)
- [Which subjects work where](#which-subjects-work-where)
- [How grading works](#how-grading-works)
- [Your data and privacy](#your-data-and-privacy)
- [Troubleshooting](#troubleshooting)
- [Project structure and scripts](#project-structure-and-scripts)
- [Disclaimer](#disclaimer)

## What it does

| Page | What you get |
|---|---|
| **New Exam** | Upload your answers to a whole exam plus its HVP and get a full YTL-style grade out of 120 points. |
| **Exams** | Every graded exam, with points per task, deductions, and a *Review Mistakes* study breakdown. |
| **Problem Revision** | Redo one task you got wrong and grade just that task against the HVP. |
| **Hint Ladder** (*Vinkit*) | Four levels of hints, from a gentle nudge to the next step, so you can finish the task yourself. |
| **Recommender** (*Suositukset*) | Pick or upload an exam; it suggests the 3 tasks that best target your weak skills. |
| **Skills** | Your strengths and weaknesses per skill, built up from every exam and revision you grade. |
| **Valkolakki extension** | A button on [Valkolakki.com](https://valkolakki.com) that grades the answer you just typed against the HVP shown there. Covers math, physics and chemistry. |

## Quick start

You need about 10 minutes. No programming knowledge is needed: you only copy and paste a few commands into a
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

### 3. Add your Gemini API key

YO Grader uses Google's Gemini AI to read and grade answers, so it needs an API key.

1. Go to [Google AI Studio](https://aistudio.google.com/apikey) and sign in with a Google account.
2. Click **Create API key** and copy the key.
3. In the `YO-grader` folder, make your own settings file from the example:

   ```bash
   # macOS / Linux
   cp .env.example .env
   ```
   ```powershell
   # Windows (PowerShell)
   Copy-Item .env.example .env
   ```

4. Open `.env` in any text editor and paste your key:

   ```ini
   GEMINI_API_KEY="paste-your-key-here"
   ```

   You can leave `APP_URL` as it is. `.env` is never committed to git, so your key stays on your computer.

### 4. Start the app

```bash
npm run dev
```

Open **<http://localhost:3000>** in your browser. To stop the app, press `Ctrl + C` in the terminal.

### Try it without a key

Every page has demo buttons that load a ready-made example, so you can look around before you have a key:

| Page | Demo button |
|---|---|
| New Exam | **Load Long Math Demo**, **Load Physics Demo** |
| Problem Revision | **Or try demo drill:** math 7.2 or physics 4 |
| Hint Ladder | **Try instant demo:** math or physics |
| Recommender | **Valmiit kokeet:** a ready-made exam to get suggestions from |

Demo results are saved like real ones. The repository also comes with a few sample results so the pages aren't
empty. You can delete exams you don't want from the **Exams** page.

## Tutorials

### 1. Grade a full exam

Use this after you have done a whole past exam on paper or in Abitti.

**You need**

- **Your answers** (required): a PDF or photos of your answers. Write each task number clearly, for example
  *Tehtävä 7.2*.
- **The exam's HVP** (recommended): the *hyvän vastauksen piirteet* PDF. It already contains the task texts, the
  points split and model answers, so it is usually the only other file you need. YTL publishes past exams and their
  HVPs on [ylioppilastutkinto.fi](https://www.ylioppilastutkinto.fi).
- *Optional:* the exam PDF itself, and an outside model solution (for example from Mafynetti).

**Steps**

1. Open **New Exam**.
2. Pick the **Subject** (Long Mathematics or Physics), the **Year** and the **Season** (Kevät / Syksy).
3. Drop your files into the upload boxes: **1. HVP** and **2. Student Submission**, plus 3 and 4 if you have them.
4. Click **Grade Exam**. Grading takes a few minutes. The page shows each step while it works.
5. When it's done, the result opens and is saved under **Exams**.

<img src="docs/images/new-exam.webp" alt="The New Exam form: subject, year, season and four upload boxes" width="820">

**Reading the result**

- The top card shows the **total score out of 120** and the percentage.
- Tasks are grouped the way the real exam is: **A-osa / B1 / B2** in math, **OSA 1–3** in physics. If you answered
  more tasks than a part allows, a yellow note says that only the best ones count, as in YTL's rules.
- Each task shows its points, a status (*Correct*, *Partially Correct*, *Incorrect*), notes on the HVP criteria,
  and every **deduction** with its points and error type (for example *−3p Algebraic error*).
- **Physics OSA 1** (multiple choice) is machine-marked in the real exam, so YO Grader doesn't grade it. Type your
  OSA 1 score into its card and the total updates.
- A **Low Confidence** flag means the grader wasn't sure, for example because the handwriting was hard to read.
  Check those tasks yourself.

**After grading**

- **Review Mistakes** writes a step-by-step breakdown of every task where you lost points: what went wrong, the
  correct solution and a key takeaway, plus a short study plan. It doesn't change your score.
- Tasks where you lost points have two buttons: **Get Hints (Vinkit)** opens the Hint Ladder for that task, and
  **Redo & Grade in Revision Tab** lets you try it again (tutorials 2 and 3).

### 2. Redo a problem (Problem Revision)

Use this to redo one task you got wrong and grade just that task.

1. Open **Problem Revision**. If you came from an exam result, the task and subject are already filled in.
2. Upload your **redone solution**: a PDF or photo of your handwritten or Abitti work.
3. Upload the **HVP PDF** for that exam. If you opened the task from an exam you graded in the last few hours, the
   HVP may still be cached. The box then says *Optional - Cached* and you can skip it.
4. Optionally type the **task number** (for example `7.2`) and pick the **subject**, or leave it on *Auto*.
5. Click **Grade Revision Problem**.

You get the score for that task, **what is correct**, the **deductions**, and the **official model solution** from
the HVP. **Show Detailed Assessor Notes** shows the grader's reasoning. Each revision is added to the Problem
Revision list and counts in your Skills.

<img src="docs/images/revision-result.webp" alt="A graded revision: 12 / 12 points, what was correct, and the official model solution" width="820">

### 3. Get unstuck with the Hint Ladder

Use this when you're stuck partway through a task and want help without seeing the whole answer.

1. Open **Hint Ladder**.
2. Enter the **task** (for example *Task 4b*) and pick **math** or **physics**.
3. Tell it what you tried or where you got stuck. Then add your draft: choose **File / Photo** to upload it, or
   **Type Draft** to type your working so far.
4. Add the HVP PDF (optional if it's cached), then click **Generate Hint Ladder**.

Hints open one tier at a time. Only open the next tier if you're still stuck:

| Tier | Name | What it does |
|---|---|---|
| 1 | **Gentle Nudge** (*Suunta / Teoria*) | Points you to the right idea or theorem. No spoilers. |
| 2 | **Sanity Check** (*Oman luonnoksen tarkistus*) | Checks whether your draft is correct so far, or where it went wrong. |
| 3 | **Guiding Question** (*Sokraattinen vinkki*) | Asks a question that leads you to the next hurdle. |
| 4 | **Next Step Only** (*Seuraava välivaihe*) | Shows just the next line of working, nothing after it. |

When you've used all four tiers you can open the full HVP model solution, after a confirmation.

<img src="docs/images/hint-ladder.webp" alt="The Hint Ladder with tiers 1 and 2 open and tiers 3 and 4 still hidden" width="820">

### 4. Find the right tasks to practise (Recommender)

Use this to choose what to practise from an exam you haven't done yet.

1. Open **Recommender**.
2. Click a ready-made exam under **Valmiit kokeet**, or upload a whole exam PDF, pick its subject and click
   **Poimi tehtävät tekoälyllä**. The AI then reads out every task.
3. Under **Kärkisuositukset sinulle (Top 3)** you get the three tasks that best target your weakest skills, each
   with the reason it was picked.
4. On a task card, **Vinkkiportaat** opens it in the Hint Ladder and **Tee & Pisteytä** opens it in Problem
   Revision.

The more exams and revisions you grade, the better the suggestions get, because they come from your Skills data.

<img src="docs/images/recommender.webp" alt="The Recommender showing the top 3 suggested tasks with reasons" width="820">

### 5. Track your skills over time

**Skills** collects every graded exam, revision and Valkolakki answer into one table of skills, for example
*Geometry*, *Mechanics* or *Stoichiometry*.

- Filter by **All Subjects / Long Math / Physics / Chemistry**, and use **Include Revisions** to count your redone
  tasks too.
- The cards at the top count **mastered skills** (70 % or more) and **priority focus** skills (under 65 % with solid
  evidence).
- **Evidence** and **Confidence** show how many graded tasks a number is based on. A low percentage from one or two
  tasks isn't a real weakness yet.
- Click a row to see the exact tasks and revisions behind that skill.

<img src="docs/images/skills.webp" alt="The Skills table with performance, evidence and confidence for each skill" width="820">

### 6. Grade answers on Valkolakki.com (browser extension)

[Valkolakki.com](https://valkolakki.com) lets you take past YO exams in the browser and shows each task's HVP right
there. The YO Grader extension adds an **Arvioi YO Graderilla** button under that HVP. It grades the answer you
typed and shows the points, a ✔ / ½ / ✘ checklist of the HVP criteria, and what to fix. It works for long and short
math, physics and chemistry.

<img src="docs/images/valkolakki-extension.webp" alt="The YO Grader panel under a Valkolakki physics task: 1 / 4 points with an HVP criteria checklist" width="440">

**Set up once** (Chrome or Edge)

1. Do the [Quick start](#quick-start) so that the app runs.
2. Build the extension:

   ```bash
   npm run build:extension
   ```

3. Go to `chrome://extensions`, turn on **Developer mode** (top right), click **Load unpacked** and choose the
   `extension/dist` folder.

**Use it**

1. Start YO Grader with `npm run dev`. The extension needs the app running.
2. On Valkolakki, open an exam, write your answer and open the task's **Hyvän vastauksen piirteet**.
3. Click **Arvioi YO Graderilla**. Grading takes about 10–60 seconds.

Each grade is also saved in YO Grader, so it shows up in Problem Revision and Skills. Valkolakki deletes its own
answers after a while, so this is the copy you keep. The extension only reads the page: it never changes your
answers or calls Valkolakki's own API. To change the feedback language (suomi / English) or the server address,
right-click the extension's icon and choose **Options**.

More details, including what to do when Valkolakki changes its page, are in [`extension/README.md`](extension/README.md).

> [!TIP]
> After you pull new code, run `npm run build:extension` again and click the reload ↻ icon on the extension in
> `chrome://extensions`.

## Which subjects work where

| | Long math | Short math | Physics | Chemistry |
|---|:---:|:---:|:---:|:---:|
| Grade a full exam | ✅ | — | ✅ | — |
| Problem Revision | ✅ | — | ✅ | — |
| Hint Ladder | ✅ | — | ✅ | — |
| Recommender | ✅ | — | ✅ | — |
| Valkolakki extension | ✅ | ✅ | ✅ | ✅ |
| Skills tracking | ✅ | ✅ | ✅ | ✅ |

Short math answers from Valkolakki count as math in Skills.

## How grading works

- **The HVP comes first.** The grader treats the exam's *hyvän vastauksen piirteet* as the rubric and follows its
  points split. The exam PDF and outside model solutions only fill gaps.
- **Subject rules.** Each subject has its own grading instructions, for example justified steps and exact answers
  in math, units and significant figures in physics, and balanced reaction equations with states of matter in
  chemistry.
- **Careful, repeatable output.** Answers go to Gemini with a low temperature and must come back as structured
  data, so every task gets points, deductions and skills in the same form.
- **Retries.** If Gemini is busy, the app retries automatically and falls back to other Gemini models before it
  gives up.
- **Confidence.** Every grade says how sure the grader is. Treat low-confidence grades as a second opinion and check
  them against the HVP yourself.

Real YO grades come from your teacher's first marking and YTL's censors. YO Grader only estimates them, and can be
wrong.

## Your data and privacy

- **Stored on your computer.** Graded exams and revisions are saved as JSON files in `data/exams.json` and
  `data/revisions.json`. There is no account and no database.
- **Sent to Google.** The files and answers you grade are sent to the Gemini API. Uploaded files are processed in
  memory and not saved to disk. On Gemini's free tier, Google may use what you send to improve its products, so
  don't upload anything private.
- **Your key stays local** in `.env`, which git ignores.

> [!TIP]
> The `data/` files are tracked in git, so if you commit after grading, your results go into the repository too.
> Leave `data/` out of your commits if you don't want that.

## Troubleshooting

<details>
<summary><b>"Gemini API key is missing or invalid" / "GEMINI_API_KEY is not configured"</b></summary>

- Check that the file is called exactly `.env` (not `.env.txt`) and sits in the `YO-grader` folder next to
  `package.json`.
- Check that the line reads `GEMINI_API_KEY="your-key"` with your real key between the quotes.
- Restart the app (`Ctrl + C`, then `npm run dev`). The key is only read at startup.
</details>

<details>
<summary><b>"High demand (503)" or "rate limit was reached"</b></summary>

Gemini is busy, or you've used your free quota for now. The app has already retried. Wait a minute or two and try
again. Grading a whole exam uses the most quota, so on the free tier try not to grade several exams back to back.
</details>

<details>
<summary><b><code>npm run dev</code> fails with "address already in use" (port 3000)</b></summary>

Something else is using port 3000, often another YO Grader still running in a different terminal. Close that
terminal, or stop the other program, and start again.
</details>

<details>
<summary><b>The Valkolakki button doesn't appear</b></summary>

- Open the task's **Hyvän vastauksen piirteet**. The button appears under it, not before.
- Check the subject. Only long math, short math, physics and chemistry are supported.
- The task needs a text answer box. Multiple-choice tasks don't get a button.
- Reload the Valkolakki page. If you rebuilt the extension, also click reload ↻ on it in `chrome://extensions`.
- Valkolakki may have changed its page. Run `npm run test:extension` and see [`extension/README.md`](extension/README.md).
</details>

<details>
<summary><b>The extension says the YO Grader server is not responding</b></summary>

Start the app with `npm run dev` and keep that terminal open. If you changed the port or run the app somewhere else,
set the address in the extension's **Options**. The **Testaa yhteys** (test connection) button there checks it.
</details>

<details>
<summary><b>A grade looks wrong</b></summary>

Check the task's confidence and the HVP criteria it lists. Common causes are hard-to-read handwriting, task numbers
that aren't marked clearly, or a missing HVP file. Grading again with the HVP uploaded and clear task numbers usually
helps.
</details>

## Project structure and scripts

```text
YO-grader/
├── server.ts                 Express server: API routes and background grading jobs (port 3000)
├── server/
│   ├── geminiService.ts      Gemini calls: exam, revision, hint and typed-answer grading
│   ├── gradingPrompts.ts     Grading instructions per subject (long math, physics, chemistry)
│   └── storage.ts            Reads and writes data/*.json
├── src/                      React app
│   ├── components/           One component per page (NewExamForm, ExamResultView, RevisionGrader, …)
│   ├── constants/skills.ts   The skill lists for math, physics and chemistry
│   └── utils/                Skill mapping and statistics, LaTeX parsing
├── extension/                Valkolakki browser extension (see extension/README.md)
├── scripts/                  Build script for the extension
├── data/                     Your graded exams and revisions (JSON)
└── docs/images/              Screenshots for this README
```

| Command | What it does |
|---|---|
| `npm run dev` | Starts the app at <http://localhost:3000>. |
| `npm run build` | Builds the app for production into `dist/`. |
| `npm start` | Runs the production build (after `npm run build`). |
| `npm run lint` | Type-checks the whole project. |
| `npm run build:extension` | Builds the browser extension into `extension/dist/`. |
| `npm run test:extension` | Tests the extension's page reading on saved Valkolakki pages (needs Playwright). |

## Disclaimer

YO Grader is an independent study project. It is not affiliated with or endorsed by the Matriculation Examination
Board (Ylioppilastutkintolautakunta, YTL) or Valkolakki. Exam tasks and HVPs belong to their publishers. You supply
them yourself, and they are only used to grade your own practice answers.
