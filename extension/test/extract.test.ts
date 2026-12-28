/**
 * Runs extension/src/extract.ts in a real Chromium page against saved Valkolakki exam
 * fragments (extension/test/fixtures), so a Valkolakki markup change shows up as a
 * failing selector here instead of a silently missing button.
 *
 * Needs Playwright's Chromium: run `npx playwright install chromium` once (Playwright itself is a
 * devDependency).
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

let chromium: any;
try {
  ({ chromium } = require('playwright'));
} catch {
  throw new Error('These tests need Playwright: npm install && npx playwright install chromium');
}

let browser: any;
let extractBundle = '';

before(async () => {
  const result = await build({
    entryPoints: [path.join(here, '../src/extract.ts')],
    bundle: true,
    format: 'iife',
    globalName: 'YOExtract',
    write: false,
    target: 'chrome110',
  });
  extractBundle = result.outputFiles[0].text;
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
});

/** An empty page with the extractor. */
async function newBlankPage() {
  const page = await browser.newPage();
  await page.addScriptTag({ content: extractBundle });
  // tsx wraps named functions inside page.evaluate callbacks in `__name(...)`, which only exists in Node.
  await page.evaluate('globalThis.__name = (fn) => fn;');
  return page;
}

/** Loads a fixture (scripts stripped) into a page at the exam frame's URL, then injects the extractor. */
async function loadFixture(name: string) {
  const html = readFileSync(path.join(here, 'fixtures', `${name}.html`), 'utf8');
  const shareMatch = html.match(/<!-- captured from (\S+) -->/);
  const page = await browser.newPage();
  await page.route('https://valkolakki.com/**', (route: any) =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: `<!doctype html><html><head><meta charset="utf-8"></head><body>${html}</body></html>`,
    })
  );
  await page.goto(`https://valkolakki.com${shareMatch ? shareMatch[1] : '/exam'}`);
  await page.addScriptTag({ content: extractBundle });
  return page;
}

/** extractTask() for the first open HVP block in the page. */
async function extractOpenTask(page: any) {
  return page.evaluate(() => {
    const X = (window as any).YOExtract;
    const gi = document.querySelector(`${X.SELECTORS.gradingInstruction}.${X.SELECTORS.gradingInstructionOpen}`);
    return {
      open: gi ? X.isGradingInstructionOpen(gi) : false,
      task: gi ? X.extractTask(gi) : null,
      exam: X.detectExam(document, location.href),
    };
  });
}

test('physics: subtask 2.1 with its HVP open', async () => {
  const page = await loadFixture('physics');
  const { open, task, exam } = await extractOpenTask(page);

  assert.equal(open, true);
  assert.deepEqual(
    { subject: exam.subject, examKey: exam.examKey, examTitle: exam.examTitle },
    { subject: 'physics', examKey: 'valkolakki:fysiikka/kevat-2025', examTitle: 'FI – Fysiikka, 21.3.2025' }
  );
  assert.equal(task.questionId, '2.1');
  assert.equal(task.maxScore, 7);
  // Subtask text carries the parent task's title and instruction.
  assert.match(task.questionText, /^2 Puhelimen akun lataaminen/);
  assert.match(task.questionText, /2\.1 Taulukossa 2\.A on esitetty/);
  assert.doesNotMatch(task.questionText, /7 p\./);
  // Answer: typed text with the equation as LaTeX.
  assert.match(task.answerText, /^Teho on \$P=UI\$ joten P = 2,4 W\.$/);
  assert.deepEqual(task.imageSrcs, []);
  assert.equal(task.unreadableEquations, 0);
  // HVP: selected version, formulas as LaTeX, no version tabs or duplicated screen-reader text.
  assert.equal(task.hvpVersion, 'Lopulliset');
  assert.ok(task.hvpText.length > 50, 'HVP text should not be empty');
  assert.doesNotMatch(task.hvpText, /Alustavat|Hyvän vastauksen piirteet/);
  await page.close();
});

test('chemistry: answer with an equation and a pasted screenshot', async () => {
  const page = await loadFixture('chemistry');
  const { task, exam } = await extractOpenTask(page);

  assert.equal(exam.subject, 'chemistry');
  assert.equal(exam.examKey, 'valkolakki:kemia/kevat-2025');
  assert.equal(task.questionId, '2.1');
  assert.equal(task.maxScore, 10);
  assert.match(task.questionText, /kaliumkloraatti KClO₃/);
  assert.match(task.answerText, /^Reaktiossa syntyy vettä \$H_\{2O\}\$ ja lämpöä vapautuu\. \[kuva 1\]$/);
  assert.equal(task.imageSrcs.length, 1);
  assert.match(task.imageSrcs[0], /^\/ktp\/authorized\/screenshot\//);
  assert.equal(task.unreadableEquations, 0);
  // Subscripts become Unicode, states of matter stay.
  assert.match(task.hvpText, /2KClO₃\(s\) → 2KCl\(s\) \+ 3O₂\(g\)/);
  assert.match(task.hvpText, /\(3 p\.\)/);
  await page.close();
});

test('long math: whole task 2 graded as one answer', async () => {
  const page = await loadFixture('math');
  const { task, exam } = await extractOpenTask(page);

  assert.equal(exam.subject, 'math');
  assert.equal(exam.mathLevel, 'pitka');
  assert.equal(task.questionId, '2');
  assert.equal(task.maxScore, 12);
  assert.match(task.answerText, /^Ratkaistaan yhtälö \$x\^\{2-4=0\}\$ joten x = 2 tai x = -2\.$/);
  assert.equal(task.unreadableEquations, 0);
  assert.match(task.hvpText, /Osatehtävä 2\.1/);
  assert.match(task.hvpText, /\$\(y-2\)\(y\+2\)\$/);
  await page.close();
});

test('equations: LaTeX from alt or src when data-latex is empty; an unreadable one is counted', async () => {
  const page = await loadFixture('math');
  // The first image is a student's real markup from December 2026: data-latex is empty.
  const answer = String.raw`Saadaan <img data-math-image="" initialized="" src="/math.svg?latex=%5Cln%20a%2B%5Cln%20b%2B%5Cln%20c%3D%5Cln%5Cleft(abc%5Cright)" class="equation" alt="\ln a+\ln b+\ln c=\ln\left(abc\right)" data-latex=""><br>muotoon <img class="equation" src="/math.svg?latex=a%2Bb%3Dc"><br>ja <img class="equation" src="" alt="" data-latex=""> loppu.`;
  await page.evaluate((html: string) => {
    const X = (window as any).YOExtract;
    const gi = document.querySelector(`${X.SELECTORS.gradingInstruction}.${X.SELECTORS.gradingInstructionOpen}`)!;
    X.gradingScope(gi).querySelector(X.SELECTORS.textAnswer).innerHTML = html;
  }, answer);
  const { task } = await extractOpenTask(page);

  assert.equal(
    task.answerText,
    String.raw`Saadaan $\ln a+\ln b+\ln c=\ln\left(abc\right)$` + '\nmuotoon $a+b=c$\nja [kaava] loppu.'
  );
  assert.doesNotMatch(task.answerText, /\$\$/);
  assert.equal(task.unreadableEquations, 1);
  // Equation images are never sent as screenshots.
  assert.deepEqual(task.imageSrcs, []);
  await page.close();
});

test('closed HVP blocks are not treated as open', async () => {
  const page = await loadFixture('physics');
  const counts = await page.evaluate(() => {
    const X = (window as any).YOExtract;
    const all = [...document.querySelectorAll(X.SELECTORS.gradingInstruction)];
    return { all: all.length, open: all.filter((gi: Element) => X.isGradingInstructionOpen(gi)).length };
  });
  assert.equal(counts.all, 3);
  assert.equal(counts.open, 1);
  await page.close();
});

test('subject detection falls back to the exam heading', async () => {
  const page = await browser.newPage();
  await page.setContent(
    '<div class="e-exam"><div class="main-exam"><div class="e-exam-heading"><h1>SV – Matematik, kort lärokurs</h1></div><p><strong>1.4.2026</strong></p></div></div>'
  );
  await page.addScriptTag({ content: extractBundle });
  const exams = await page.evaluate(() => {
    const X = (window as any).YOExtract;
    return {
      heading: X.detectExam(document, 'https://valkolakki.com/exam'),
      history: X.subjectFromTitle('FI – Historia'),
      slugUnsupported: X.detectExam(document, 'https://valkolakki.com/exam?share=%2Fyo-kokeet%2Fhistoria%2Fkevat-2025')
        .subject,
    };
  });
  assert.equal(exams.heading.subject, 'math');
  assert.equal(exams.heading.mathLevel, 'lyhyt');
  assert.equal(exams.heading.examTitle, 'SV – Matematik, kort lärokurs, 1.4.2026');
  assert.equal(exams.history.subject, null);
  assert.equal(exams.slugUnsupported, null);
  await page.close();
});

test("T28: the exam's tasks: own HVP and a text answer, open or closed, subtasks instead of their parent", async () => {
  const page = await newBlankPage();
  const tasks = await page.evaluate(() => {
    const hvp = '<div class="e-grading-instruction"></div>';
    const answer = '<div class="text-answer-container"><div class="text-answer"></div></div>';
    const task = (id: string, points: number, inner: string) =>
      `<div class="e-exam-question"><h4 class="exam-question-title"><strong class="exam-question-title__display-number">${id} </strong>Title<span class="e-score">${points} p.</span></h4>${inner}</div>`;
    document.body.innerHTML =
      task('1.', 12, answer + hvp) +
      task(
        '2.',
        9,
        `<div class="exam-question-instruction">Shared</div>` + task('2.1', 4, answer + hvp) + task('2.2', 5, hvp) + hvp
      ) +
      task('3.', 12, task('3.1', 6, answer) + task('3.2', 6, answer) + hvp) +
      task('4.', 12, answer + hvp) +
      task('4.', 12, answer + hvp) +
      task('5.', 12, answer);
    return (window as any).YOExtract.extractTaskIndex(document);
  });
  assert.deepEqual(tasks, [
    { taskId: '1', maxScore: 12, text: '1 Title' },
    { taskId: '2.1', maxScore: 4, text: '2 Title\n\nShared\n\n2.1 Title' },
    { taskId: '3', maxScore: 12, text: '3 Title' },
    { taskId: '4', maxScore: 12, text: '4 Title' },
  ]);
  await page.close();
});
