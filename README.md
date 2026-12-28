<div align="center">

# YO Grader

**Grades the answers you type on Valkolakki.com against each task's official grading criteria, and tracks your skills.**

For practising the Finnish matriculation exam (ylioppilaskoe): long and short math, physics and chemistry.

![React 19](https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=white)
![Vite 6](https://img.shields.io/badge/Vite-6-646cff?logo=vite&logoColor=white)
![DeepSeek](https://img.shields.io/badge/AI-DeepSeek-4d6bfe)
![Node.js 20+](https://img.shields.io/badge/Node.js-20%2B-339933?logo=nodedotjs&logoColor=white)

<img src="docs/images/practice.webp" alt="The Practice page: what to practise next as one queue, with each score drawn as point blocks" width="820">

</div>

On [Valkolakki.com](https://valkolakki.com) you can take past YO exams in the browser and open each task's
**hyvän vastauksen piirteet** (HVP, the official description of a good answer). YO Grader adds an
**Arvioi YO Graderilla** button under that HVP. It grades the answer you just typed against the HVP and shows the
points, a ✔ / ½ / ✘ checklist of the HVP's criteria, and what to fix. Every grade is saved in the YO Grader app on
your own computer, which tells you what to practise next and which skills keep costing you points.

> [!NOTE]
> YO Grader is a practice tool. Its scores are estimates to learn from, not official grades.

## Contents

- [How it fits together](#how-it-fits-together)
- [Quick start](#quick-start)
  - [Windows without admin rights (portable zip)](#windows-without-admin-rights-portable-zip)
- [Tutorials](#tutorials)
  1. [Grade an answer on Valkolakki](#1-grade-an-answer-on-valkolakki)
  2. [Practise what needs it most](#2-practise-what-needs-it-most)
  3. [Review your answers](#3-review-your-answers)
  4. [Track your skills](#4-track-your-skills)
  5. [Change how it looks](#5-change-how-it-looks)
- [How grading works](#how-grading-works)
- [Your data and privacy](#your-data-and-privacy)
- [Sharing with friends](#sharing-with-friends)
- [Using two computers](#using-two-computers)
- [Updates](#updates)
- [Reporting a problem](#reporting-a-problem)
- [Troubleshooting](#troubleshooting)
- [Project structure and scripts](#project-structure-and-scripts)
- [Disclaimer](#disclaimer)

## How it fits together

```mermaid
flowchart LR
    V["Valkolakki exam page<br/>your answer + the HVP"] -->|"Arvioi YO Graderilla"| E["Browser extension<br/>reads the task, answer and HVP"]
    E -->|"localhost:3000"| S["YO Grader app<br/>grades with DeepSeek, saves the grade"]
    S --> E
    S --> P["Practice page<br/>what to do next"]
    S --> A["Answers page<br/>grades by exam"]
    S --> K["Skills page<br/>strengths and weaknesses"]
```

| Part | What it does |
|---|---|
| **Browser extension** (Chrome or Edge) | Puts the grade button and result panel under each HVP on Valkolakki. It only reads the page. |
| **YO Grader app** (runs on your computer) | Grades each answer with DeepSeek, saves it, and shows the **Practice**, **Answers** and **Skills** pages at <http://localhost:3000>. |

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

### 2. Get the code and run setup

```bash
git clone https://github.com/f-e-s-h/YO-grader.git
cd YO-grader
npm install
npm run setup
```

The repository is private. If you are a friend trying it out, ask for access first. Without `git`, use the green
**Code → Download ZIP** button on GitHub, unzip the folder and run `npm install` and `npm run setup` inside it.

`npm run setup` checks that your Node.js is new enough, creates your settings file `.env` from `.env.example`, builds
the browser extension into `extension/dist`, and prints the next steps. It works the same in PowerShell and on macOS,
and it never overwrites a `.env` you already have, so you can run it again at any time.

### 3. Start the app

```bash
npm run dev
```

Open **<http://localhost:3000>**. The **Harjoittele** (Practice) page shows the first steps until you grade
something. Keep this terminal open while you practise; to stop the app, press `Ctrl + C`.

The app is in Finnish. The **FI / EN** switch in the header changes it to English, and the choice is remembered. The
model's feedback stays in the language it was graded in.

### 4. Add your AI API key

YO Grader grades answers with DeepSeek, so it needs a DeepSeek API key.

1. Get a key: go to the [DeepSeek platform](https://platform.deepseek.com/api_keys), sign in, click
   **Create new API key** and copy it. DeepSeek is prepaid, so add some balance under **Top up**.
2. In the app, open **Asennus** (Setup) in the header, paste the key under **API-avaimet** (API keys) and click
   **Tallenna ja testaa** (Save and test). It says whether the key works and how much balance is left, and warns when
   the balance is low. The key works at once, without a restart.

The key is saved in the file `.env` in the `YO-grader` folder. It stays on your computer: it is never committed to git,
and the app never shows it again. On the same page you can test, replace or remove it. You can also edit
`DEEPSEEK_API_KEY` in `.env` by hand; then restart the app.

### 5. Install the extension

`npm run setup` already built the extension. In Chrome (or Edge) go to `chrome://extensions`, turn on
**Developer mode** (top right), click **Load unpacked** and choose the `extension/dist` folder (setup prints its full
path). That's it: open an exam on Valkolakki and follow tutorial 1.

The app accepts requests only from this extension, so there is no ID to copy: `EXTENSION_ID` in `.env` stays empty.

### Windows without admin rights (portable zip)

On a school or work laptop where you can't install programs, use the portable version instead of steps 1–4. It
brings its own Node.js, so you need no installer, no admin rights, no `git` and no `npm`.

1. Download `YO-Grader-<version>-windows-x64-portable.zip` from the repository's **Releases** page and extract it
   (right-click → **Extract All**) to a folder of your own, for example `Documents\YO Grader`. Don't run it from
   inside the zip.
2. Double-click **Start YO Grader.bat**. If Windows SmartScreen warns you, click **More info → Run anyway**.
3. The app starts and opens in your browser. The first time it opens the Setup page: paste your API key there (step 4
   above). Keep the black window open while you practise; close it to stop the app.
4. Install the extension as in step 5, choosing the `extension` folder inside `YO Grader`.

Your grades are in `app\data` and your key in `app\.env`. From version 0.4.0 on, the portable version
[updates itself](#updates), extension included, and never touches those two. Keep the folder somewhere you can write
to, such as `Documents` (not `Program Files`). If your school has turned off **Developer mode** in Chrome and Edge,
the extension can't be installed there: use your own computer instead, and don't try to get around the school's
settings.

To build the zip yourself: `npm run build:portable` (it lands in `release/`). The releases on GitHub are built and
published automatically (see [How releases work](#how-releases-work)).

## Tutorials

### 1. Grade an answer on Valkolakki

1. Make sure the app is running (`npm run dev`, or **Start YO Grader.bat** in the portable version).
2. On [Valkolakki.com](https://valkolakki.com), open a long math, short math, physics or chemistry exam and click
   **Katso tai harjoittele koe**.
3. Write your answer. Equations from the equation editor and pasted screenshots (for example GeoGebra or Ketcher)
   are included.
4. Open the task's **Hyvän vastauksen piirteet**. The **Arvioi YO Graderilla** button appears under it.
5. Click it. Grading takes about 10–60 seconds. While it runs, **Peruuta** (Cancel) stops waiting. If the answer was
   already sent, the app may still finish the grade and save it on the Answers page.

Pasted screenshots are shrunk before they are sent (at most 1600 px on the long side, under about 1.5 MB each), so
large pastes go through. At most 8 are sent. If one couldn't be loaded or was over the limit, the panel says so:
**1 kuva jäi pois arvioinnista** (1 image was left out of this grade).

<img src="docs/images/valkolakki-extension.webp" alt="The YO Grader panel for a Valkolakki physics task: 1 / 4 points as point blocks, with an HVP criteria checklist" width="440">

The panel shows:

- **the points**, for example *1 / 4 p.*, how sure the grader is, and the same score as **point blocks**: one square
  per point (full, half or empty), grouped by HVP criterion;
- **Pisteytys HVP:n mukaan**: each HVP criterion with ✔ (met), ½ (partly) or ✘ (missed) and its points;
- **Oikein**, **Pistemenetykset** and **Mallivastauksen idea**: what was right, where points went, and the model
  approach.

Each section can be opened and closed. The criteria start open and the rest closed: click a heading, or press Enter or
Space on it, to open it.

Under **Pistemenetykset** you also see the kind of error, and a task you have graded before shows its attempts, for
example *Yritys 3: 4 → 7 → 9 p.*

**Several tasks at once:** open the HVPs of the tasks you've answered, and the topmost panel offers **Arvioi kaikki
avoimet (3)** (Grade all open tasks). They are graded one after another. Tasks without an answer, and ones whose current
answer already has a grade, are skipped. **Peruuta** stops the rest too.

Improved your answer? Click **Arvioi uudelleen** to grade it again. The new grade replaces the old one in the app.
If you close and reopen the HVP, the last grade is shown again, marked if you've changed the answer since.

The panel takes its colours from the theme you've picked in Valkolakki's own menu, **Teematin** (the palette icon in the
top bar), from the white ones to the black **3am**. Switch the theme and an open panel changes with it.

To change the language (suomi / English), right-click the extension's **YO ✓** icon and choose **Options**. It sets
the language of the feedback, the panel and the Options page, and open panels switch at once, without a page reload.
Feedback you already got stays in the language it was graded in. How much the panel moves when a grade arrives is set in
the app, see [Change how it looks](#5-change-how-it-looks).

> [!TIP]
> After you pull new code, run `npm run build:extension` again and click the reload ↻ icon on the extension in
> `chrome://extensions`.

### 2. Practise what needs it most

**Harjoittele** (Practice) is the page that opens at <http://localhost:3000>.

**Tänään** (Today) at the top is a short set of tasks for the day: about 15 points, which is about 45 minutes at exam
pace. They are real YO tasks, picked for the skills that are weakest and haven't been practised for a while, with
subjects and skills mixed. Do them on Valkolakki and grade them there: each task gets a tick, and only then shows which
skill it trained. The set stays the same all day.

Some are tasks you have done before. A task marked **uusi** (new) is one you haven't graded yet, from an exam you have
opened on Valkolakki with the extension on. An exam you have never opened is never suggested, so it stays fresh for a
full practice exam. When such a task has several parts, the first one you haven't done comes first.

Under it is the practice queue, most needed first:

- **Tasks to redo:** the latest grade is under 70 %. A task rests before it comes back: 1 day after your first attempt,
  then 3, 7 and 21 days. A line under the queue says how many tasks are resting and when the next one is due. **Avaa koe Valkolakissa** (Open the exam on Valkolakki) takes you
  to the exam.
- **Grades to check:** the grader wasn't sure and points were lost. Read the grade against the HVP before you trust it.
- **Weak skills:** the average is under 65 % over at least 2 tasks. Pick a new task that uses the skill.

Next to the queue are **Hallussa** (Mastered: tasks at 90 % or more), **Aineittain** (By subject: the average of your
last five grades) and **Viimeksi arvioitu** (Recently graded). A grade that arrived since your last visit is shown at
the top first.

### 3. Review your answers

Open **Vastaukset** (Answers) in the header. New grades appear by themselves, also while the page is open next to
Valkolakki.

- Grades are **grouped by exam**. Each exam shows how many tasks you've graded and their points added up, for
  example *6 / 11 p*.
- **Search** by task, exam or feedback text, filter by **subject**, or show only **low-confidence** grades
  (*Vain epävarmat arviot*). The filters stay while you open a grade and come back, and
  they are in the page's address, so you can bookmark a filtered list.
- **Avaa Valkolakissa ↗** (Open on Valkolakki) takes you back to that exam, to try a task again.
- Click a task to see the whole grade: the score as point blocks, the HVP checklist, what was correct, points lost and
  why, the model approach, other accepted methods, and the skills the task counted towards.
- On a grade, **the buttons beside the title** or the ← and → keys go to the previous and next graded task of the same
  exam.
- Every page has its own address: `#/practice`, `#/answers`, `#/answers/<grade id>` for one grade, `#/skills` and
  `#/setup`. Back and Forward work, and you can bookmark or refresh a grade.
- **Korjaa pisteet** (Correct the points) is for a grade you know is wrong: give the right points and, if you like, why.
  Skills, progress and practice then count your points, the grade is marked *korjattu* (corrected), and the grader's
  own score stays visible. The same form takes you back to the grader's points.
- **Arvioi uudelleen** (Grade again) grades the same saved answer again, without Valkolakki. The new grade replaces the
  old one, and the attempt line marks it *sama vastaus* (same answer). It isn't offered for answers with screenshots,
  because those aren't saved: grade them again on Valkolakki.
- **Poista** (Delete) removes a grade, for example a test click. It disappears at once, and **Kumoa** (Undo) stays
  for 6 seconds before the delete is final. A deleted grade stops counting in Skills.
- If the app can't reach its server, it says so and offers **Yritä uudelleen** (Retry), instead of showing an empty
  list.

<img src="docs/images/answers.webp" alt="The Answers page: graded Valkolakki tasks grouped by exam, with points per task and per exam" width="820">

<img src="docs/images/grade-detail.webp" alt="One graded task: the score as point blocks, the HVP criteria with points, what is correct, points lost, and the model approach" width="820">

### 4. Track your skills

**Taidot** (Skills) turns every graded task into one table of skills, for example *Electricity*, *Stoichiometry* or
*Algebra*.

- Filter by subject: **Kaikki aineet / Matematiikka / Fysiikka / Kemia** (all, math, physics, chemistry). Short math
  counts as math. The filter applies to the whole page, the number of graded answers included.
- The cards at the top count **Hallussa** (mastered) skills, 70 % or more over at least 3 tasks, and
  **Harjoiteltavaa** (needs work) skills, under 65 % over at least 3 tasks.
- **Arvioitu arvosana** (Projected grade) says what your graded tasks would give in a whole exam, for example *M, ≈ 78 /
  120 p*. It scales your share of points to 120 and compares it with the average of YTL's grade boundaries from the last
  three spring or fall exams, whichever you choose. A subject shows up once it has 5 graded tasks. It is only an
  estimate: YTL sets the real boundaries after each exam.
- **Mihin pisteet menevät** (Where the points go) shows which kinds of errors cost you the most points, for example
  *Laskuvirhe 34 %*.
- **Näyttö** (evidence) and **Luotettavuus** (confidence) show how many graded tasks a number is based on: 0–2 tasks
  is low, 3–5 medium, 6 or more high. A low percentage from one or two tasks isn't a real weakness yet.
- A skill's percentage weighs recent tasks more: a task counts half as much as one graded 60 days later. The skill tag
  the grader gave (strong, adequate or weak) also moves the task's score for that skill.
- A skill you haven't practised for over 45 days says how long it has been.
- Skills with no graded tasks yet are hidden behind **Näytä N taitoa ilman dataa** (show N skills without data).
- Click a row to see the exact tasks behind that skill, and a task to open its grade.

<img src="docs/images/skills.webp" alt="The Skills page: a progress chart per subject and the skills table, weakest skills first" width="820">

### 5. Change how it looks

**Ulkoasu** (Appearance) in the header opens a side panel. Changes show at once, and the browser remembers them.

- **Väri** (Colour): **Oranssi**, **Sininen** or **Oma** (orange, blue or your own, picked on a slider).
- **Tausta** (Background): **Vaalea**, **Sävytetty** or **Musta** (light, tinted or black). Tinted is a dark background in
  your colour: warm brown with orange, navy with blue.
- **Vaihda tietokoneen mukaan** (Follow your computer), on from the start: light while your computer is set to light, and
  the dark background you picked last while it is set to dark. Picking a background yourself turns it off.
- **Liike** (Motion): **Kaikki**, **Hillitty** or **Pois** (all, subtle or off). The grading panel on Valkolakki follows
  it too. If your system asks to reduce motion, it is always off.

The colour and background are for the app. The grading panel uses Valkolakki's theme instead, so it matches the exam page.

<img src="docs/images/appearance.webp" alt="The Practice page on a tinted dark background, with the Appearance side panel open: colour, background and motion" width="820">

<sub>The screenshots of the app use example grades.</sub>

## How grading works

- **The HVP is the rubric.** The extension sends the task text, your answer (equations as LaTeX), up to 8 pasted
  screenshots, and the HVP version you have open (*Alustavat* or *Lopulliset*). The grader follows that HVP's points
  split, criterion by criterion.
- **Subject rules.** Each subject has its own grading instructions, for example justified steps and exact answers
  in math, units and significant figures in physics, and balanced reaction equations with states of matter in
  chemistry.
- **Which model grades.** Text answers go to DeepSeek V4 Pro. Answers with pasted screenshots go to DeepSeek V4.1
  Flash, because Pro can't see images.
- **Another model.** If DeepSeek retires one of these before YO Grader is updated, name the replacement in `.env` and
  restart: `DEEPSEEK_MODELS` for text answers and `DEEPSEEK_IMAGE_MODELS` for answers with screenshots (best first,
  separated by commas).
- **Careful, repeatable output.** The model answers at a low temperature and must return structured data, so every
  grade has points, criteria, feedback and skills in the same form.
- **Retries.** If the AI service is busy or the connection drops, the app retries automatically, then falls back from DeepSeek Pro to DeepSeek
  Flash before it gives up. A reply that was cut off also moves on
  to the next model.
- **Time limit.** Grading stops after 3.5 minutes with "Grading took too long", so the panel never waits for a grade
  that won't come.
- **Score checks.** Each criterion's points are kept between 0 and its maximum. If the criteria don't add up to the
  score, the score becomes their sum, the confidence drops to at most Medium, and the confidence notes say so
  ("Pisteet korjattu" / "Score corrected"). The confidence also drops when the criteria are worth more or fewer points
  than the whole task.
- **What it costs.** Each grade shows about what it cost, usually around one cent, and **Asennus** (Setup) adds up today
  and this month. The numbers come from DeepSeek's price list, where the peak hours (weekdays 01–04 and 06–10 UTC) cost
  double. If the prices change before YO Grader is updated, set `DEEPSEEK_PRICES` in `.env`.
- **Confidence.** Every grade says how sure the grader is. Treat low-confidence grades as a second opinion and check
  them against the HVP yourself.

Real YO grades come from your teacher's first marking and YTL's censors. YO Grader only estimates them, and can be
wrong.

## Your data and privacy

- **Stored on your computer.** Grades are saved in `data/revisions.json`, the latest grade for each task. There is
  no account and no database. Before each save, the previous good file is copied to `data/revisions.json.bak`.
- **Sent to DeepSeek.** Each answer, its task text and the HVP go to DeepSeek's API, which stores what you send on
  servers in China. The first time you open a math, physics or chemistry exam on Valkolakki, the texts of its tasks go
  there too (not your answers), so that DeepSeek can name the skill each one trains. Only the task numbers, points and
  skills are saved, in `data/task-index.json`.
- **Reachable only from your computer.** The app listens on `127.0.0.1` only, and only answers to the addresses
  `http://localhost:3000` and `http://127.0.0.1:3000` (any other host name gets a 403). Its API only answers its own
  page and the YO Grader extension (`EXTENSION_ID="*"` in `.env` would accept any extension). Other devices on your
  network, and other websites and extensions in your browser, can't use it or your key.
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
[Quick start](#quick-start): `npm install` and `npm run setup` do most of it.

## Using two computers

If you study on two computers (say, a school laptop and one at home), YO Grader can keep the same grades on both
through **Google Drive**. You need the Google Drive app (Google Drive for desktop) on both computers, signed in to
the **same** Google account.

1. On the first computer, open YO Grader's **Setup** page (**Asennus** in the header). Under
   **Synkronointi toiselle koneelle**, click **Käytä Google Drivea (G:\Oma Drive)**. YO Grader makes a `YO Grader`
   folder in your Drive.
2. Do the same on the other computer. After a minute, the grades of both computers are on both, and the card lists
   both computers.

From then on it runs by itself. A new or deleted grade is written to Drive a couple of seconds later, and YO Grader
picks up the other computer's changes when it starts and once a minute while it runs. **Synkronoi nyt** syncs at
once. Before you shut a computer, give Google Drive a moment to finish uploading (its taskbar icon shows when it is
done).

- A regrade on one computer replaces the earlier grade of that task on both, and the earlier score stays in the
  attempt history. A grade deleted on one computer is deleted on the other too.
- Your API key (`.env`) and problem reports don't sync: put your key in `.env` on each computer.
- Each computer writes only its own file in `My Drive\YO Grader`, so the two never overwrite each other. Don't edit
  those files. **Poista käytöstä** turns sync off on that computer and leaves the files where they are.
- If Google Drive isn't found automatically, click **Toinen kansio** and type the folder's whole path, for example
  `G:\Oma Drive`.

## Updates

### Portable version (Windows)

From version 0.4.0 on, the portable YO Grader updates itself: no new zip to download and nothing to copy. It looks
for a new version on GitHub 30 seconds after it starts and every 6 hours after that. There are two kinds of update:

- **Fixes** (for example 0.4.1 → 0.4.2) download in the background and install the next time you start YO Grader.
  A bar at the top of the app says **Korjaus 0.4.2 on ladattu**. Click **Käynnistä uudelleen nyt** to install it at
  once, or just carry on.
- **New versions with new features** (0.4.x → 0.5.0) wait for you. The bar says **YO Grader 0.5.0 on saatavilla**:
  **Mitä uutta** shows what changed, and **Päivitä nyt** installs it. YO Grader restarts in the same black window and
  the page reloads by itself after a few seconds. Keep the black window open meanwhile.

An update never changes your grades (`app\data`) or your API key (`app\.env`). It can't start while a grade is
running: wait until the grade is done. The browser extension updates too: Chrome reloads it from the `extension`
folder within a couple of minutes. A Valkolakki tab that was open before that says **YO Grader päivittyi. Lataa tämä
sivu uudelleen (F5)** when you grade: press F5.

If a new version fails to start, YO Grader goes back to the version you had, by itself, and says so in an orange bar.
It skips that version until a newer one comes out. Report it if you can (see [Reporting a problem](#reporting-a-problem)).

The **Päivitykset** (Updates) card on the **Setup** page (**Asennus** in the header) shows your version and when it
last looked, and has:

- **Tarkista nyt**: look for a new version now.
- **Palaa versioon …**: go back to the version you had before the last update.
- **Asenna korjaukset automaattisesti**: on by default. Turn it off and fixes wait for a click, like new features.

To never contact GitHub, put `UPDATE_CHECK="off"` in `app\.env` and restart YO Grader.

> [!IMPORTANT]
> **Coming from 0.3.x:** versions before 0.4.0 can't update themselves, so move to 0.4.0 by hand once:
>
> 1. Download `YO-Grader-0.4.0-windows-x64-portable.zip` (or newer) from **Releases** and extract it to a new folder.
> 2. Close the old YO Grader's black window. Copy `app\.env` and the `app\data` folder from the old folder into the
>    new folder's `app` folder (replace the files there).
> 3. Start the new **Start YO Grader.bat**.
> 4. On `chrome://extensions`, click **Remove** on the old YO Grader for Valkolakki, then **Load unpacked** and choose
>    the `extension` folder inside the new folder.
> 5. Check that your grades are there, then delete the old folder.
>
> Every update after that is automatic.

### From source (git)

A git checkout never updates itself (its Updates card says so). Update it with `git pull`, then `npm install`,
restart `npm run dev`, run `npm run build:extension` and click the extension's reload button ↻ on
`chrome://extensions`.

### How releases work

For the maintainer: every merge to `main` that passes CI is released automatically.

- The `release` job in `.github/workflows/ci.yml` runs after the checks pass. `tools/next-version.mjs` picks the next
  patch version (`0.4.0`, then `0.4.1`, `0.4.2`…), the job builds the portable zip, a small update zip (~2 MB, no
  Node.js inside) and `latest.json`, and publishes them as the GitHub release `v<version>`, with the merged PRs'
  titles as the notes. That is what **Mitä uutta** shows, so write PR titles a student can read. The release page
  also says which zip to download for a new install.
- A merge that only changes docs or tests releases nothing. A merge whose checks fail releases nothing.
- `package.json` and `extension/manifest.json` hold `MAJOR.MINOR.0`; CI adds the patch number at release time and
  never commits it. A new patch is a **fix** and installs by itself. To ship a **feature** update (the **Päivitä nyt**
  bar), bump the minor version in both files (`0.4.0` → `0.5.0`) in the between-rounds infra PR; its merge is
  released as `0.5.0`.
- A bad release: merge a fix, and it goes out as the next patch. Copies where it failed to start have already gone
  back by themselves.
- The Node.js inside the zip is pinned (`NODE_VERSION` in `tools/build-portable.mjs`). Changing it makes every copy
  download the full 40 MB zip once instead of the small one.
- To try a build without releasing it, run `npm run build:portable`, or run the **Portable build** workflow by hand
  from the Actions tab (it keeps the zips as a run artifact).

## Reporting a problem

If a grade looks wrong (wrong max points, a missed criterion, a strange error), report it where you see it:

- **On Valkolakki:** click **Ilmoita ongelmasta** under the grade (or under an error), write what went wrong, and click
  **Tallenna ja kopioi**.
- **In the app:** open the grade and click **Ilmoita ongelmasta** in the bar at the top. **Kopioi vianetsintätiedot**
  copies the same information without saving it.

The report is saved to `data/bug-reports.txt` (`app\data\bug-reports.txt` in the portable version), newest last, and
copied, so you can paste it straight into a chat with Claude or send the whole file. It holds your note, the task, the
HVP, your answer, the points (including the max points read from the page) and the model's reply. It never holds your
API key. Nothing is saved unless you click the button.

## Troubleshooting

<details>
<summary><b>"No AI API key is set", or "DeepSeek doesn't accept your API key"</b></summary>

- Open the app's **Asennus** (Setup) page, paste your key again under **API-avaimet** (API keys) and click
  **Tallenna ja testaa** (Save and test). Copy the whole key, without spaces or quotes.
- If the page says the key is also set in the computer's environment variables, change or remove `DEEPSEEK_API_KEY`
  there: that one replaces the saved key every time the app starts.
- If you edited `.env` by hand, check that the file is called exactly `.env` (not `.env.txt`), and restart the app.
</details>

<details>
<summary><b>"Your DeepSeek balance has run out (402)"</b></summary>

DeepSeek is prepaid. Top up on the [DeepSeek platform](https://platform.deepseek.com/top_up), then click
**Arvioi uudelleen**.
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

Start the app and keep its window open: `npm run dev`, or **Start YO Grader.bat** in the portable version. The panel
shows the step for your installation once the extension has reached the app at least once. The extension's
**Options** page has a **Testaa yhteys** (test connection) button. The app only accepts connections from the same
computer, so the browser must run on the computer where the app runs.
</details>

<details>
<summary><b><code>npm run dev</code> fails with "address already in use" (port 3000)</b></summary>

Something else is using port 3000, often another YO Grader still running in a different terminal. Close that
terminal, or stop the other program, and start again.
</details>

<details>
<summary><b>"Grading took too long"</b></summary>

The AI service didn't answer within 3.5 minutes, even after retries and the backup models. Wait a minute and click
**Arvioi uudelleen**.
</details>

<details>
<summary><b>"The answer's images are too large to send"</b></summary>

The pasted screenshots are over 20 MB together. Use fewer or smaller screenshots and grade again. The extension
shrinks screenshots before sending, so this mostly happens with an extension built from older code: run
`npm run build:extension` and reload the extension.
</details>

<details>
<summary><b>"data/revisions.json is unreadable"</b></summary>

The grades file was damaged, for example by a merge-conflict marker or a hand edit. The app shows this instead of an
empty list and doesn't write over the file. Fix the JSON in `data/revisions.json`, or replace it with
`data/revisions.json.bak` (the previous good copy) if the message says one exists, then reload.
</details>

<details>
<summary><b>The app answers "403" or the extension can't connect </b></summary>

- Open the app as `http://localhost:3000` or `http://127.0.0.1:3000`. Other host names are refused.
- The app accepts only the extension with the ID `oogelnpgkehpmjjmddlbbibeknfimnoh`. If `chrome://extensions` shows
  another ID, you have an old copy: remove it and load the current extension folder again.
- `EXTENSION_ID` in `.env` should be empty. Set it only if you changed the extension's `key`: to the ID shown on
  `chrome://extensions`, or to `*` to accept any extension. Restart the app after changing `.env`.
</details>

<details>
<summary><b>An update doesn't install, or YO Grader went back to the earlier version</b></summary>

- **"Päivitysten tarkistus ei onnistunut"** on the Setup page: YO Grader couldn't reach GitHub (no internet, or a
  school network that blocks it). Nothing is broken; it tries again in 6 hours, or click **Tarkista nyt**.
- The black window says **Päivitystä … ei voitu asentaa**: a file was in use (often antivirus or OneDrive scanning the
  folder), and YO Grader started the version you had instead. It downloads the update again after it starts and
  tries once more at the next start.
- The orange bar says **Versio … ei käynnistynyt**: the new version crashed, so YO Grader went back by itself. Your
  grades are safe. Report it (see [Reporting a problem](#reporting-a-problem)); the next fix installs as usual.
- Still stuck: move to the newest version by hand, as in [Coming from 0.3.x](#portable-version-windows).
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
│   ├── components/           The pages (Practice, Answers, one grade, Skills, Setup) and their parts
│   ├── hooks/, lib/          Loading, updates, colours and motion; pure helpers with tests
│   ├── i18n/                 Every UI text in Finnish and English
│   └── fonts/                Finlandica, the app's typeface (SIL OFL 1.1)
├── server/
│   ├── index.ts              Starts the server: grading API and the app (127.0.0.1:3000)
│   ├── app.ts, routes/       The Express app and its routes (health, grade-answer, revisions)
│   ├── gradingService.ts     Grades one answer: picks the models, retries, falls back, enforces the time limit
│   ├── grading/              Retries, JSON clean-up and checks that turn the model's reply into a grade
│   ├── taskIndex/            The tasks of exams you have opened, with the skill DeepSeek gave each
│   ├── providers/            Calls DeepSeek (Pro for text, Flash for screenshots)
│   ├── security.ts           Host and origin checks
│   ├── update/               Self-update of the portable build: check, download, install, launcher, rollback
│   └── storage.ts            Reads and writes data/revisions.json safely (one grade per task)
├── prompts/                  Grading instructions: one .md file per text block, read by loader.ts
│   └── eval/                 A small grading regression set (npm run eval)
├── shared/
│   ├── contract/             Types shared by the app, the server and the extension
│   └── domain/               Pure logic: skill lists and matching per subject, skill statistics, the practice
│                             queue, the daily sheet, point blocks, colours, grouping by exam, LaTeX parsing
├── extension/                Valkolakki browser extension and its build script (see extension/README.md)
├── tools/                    Repository tooling (npm run setup, lane check, test helpers)
├── data/                     Your grades (JSON, created on first start, not tracked by git)
└── docs/                     Screenshots for this README, and the improvement plan
```

| Command | What it does |
|---|---|
| `npm run setup` | First-time setup: checks Node.js, creates `.env`, builds the extension, prints the next steps. |
| `npm run dev` | Starts the app at <http://localhost:3000>. |
| `npm run build` | Builds the app for production into `dist/`. |
| `npm start` | Runs the production build (after `npm run build`). |
| `npm run clean` | Deletes the build output (`dist/` and `extension/dist/`). |
| `npm run lint` | Type-checks the whole project. |
| `npm run build:extension` | Builds the browser extension into `extension/dist/`. |
| `npm run build:portable` | Builds the portable Windows zip (own Node.js, no admin rights needed) into `release/`. |
| `npm run test:extension` | Tests the extension's page reading on saved Valkolakki pages (needs Playwright's Chromium: `npx playwright install chromium`). |
| `npm test` | Runs the unit tests (`**/*.test.ts` in `app/`, `server/`, `shared/`, `prompts/` and `tools/`). |
| `npm run format` | Formats the code with Prettier (`npm run format:check` only checks). |
| `npm run eval` | Grades the regression set in `prompts/eval/` with the running app and compares the scores with the real ones. Each run costs API credits, and the graded answers are saved like any other (see `prompts/eval/README.md`). |
| `npm run verify` | Runs every check in order: format, types, unit tests, both builds and the extension tests. |

## Disclaimer

YO Grader is an independent study project. It is not affiliated with or endorsed by the Matriculation Examination
Board (Ylioppilastutkintolautakunta, YTL) or Valkolakki. Exam tasks and HVPs belong to their publishers; YO Grader
only reads them from the page you have open, to grade your own practice answers.
