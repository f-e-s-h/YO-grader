/**
 * Grading evaluation: grades known submissions several times and compares the result with
 * the scores you know to be right.
 *
 *   npm run eval                       all cases, 3 repeats each
 *   npm run eval -- --repeats 5        more repeats (better variance estimate)
 *   npm run eval -- --case sample-math one case
 *   LLM_PROVIDER=gemini npm run eval   same cases on the other provider
 *
 * A case is a folder in eval/cases/ with:
 *   case.json        { "subject": "math"|"physics", "year": 2023, "season": "spring"|"autumn",
 *                      "expected": { "<task number>": <points>, ... } }
 *   hvp.pdf          the assessment criteria
 *   submission.pdf   the answers (a .jpg/.png/.webp photo also works)
 *   exam.pdf, solution.pdf   optional
 *
 * Each repeat is one independent grading (GRADING_RUNS=1), so the spread between repeats shows
 * how stable the grader is. Results are written to eval/results/.
 */
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { activeProvider, gradeExam, UploadedFilePart } from '../server/aiService';
import { GradedExam } from '../src/types';

dotenv.config();

interface EvalCase {
  name: string;
  dir: string;
  subject: 'math' | 'physics';
  year: number;
  season: 'spring' | 'autumn';
  expected: Record<string, number>;
}

const CASES_DIR = path.join(process.cwd(), 'eval', 'cases');
const RESULTS_DIR = path.join(process.cwd(), 'eval', 'results');

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function findFile(dir: string, base: string): UploadedFilePart | undefined {
  for (const ext of ['pdf', 'jpg', 'jpeg', 'png', 'webp']) {
    const file = path.join(dir, `${base}.${ext}`);
    if (fs.existsSync(file)) {
      const mimetype = ext === 'pdf' ? 'application/pdf' : `image/${ext === 'jpg' ? 'jpeg' : ext}`;
      return { fieldname: base, originalname: path.basename(file), mimetype, buffer: fs.readFileSync(file) };
    }
  }
  return undefined;
}

function loadCases(only?: string): EvalCase[] {
  if (!fs.existsSync(CASES_DIR)) return [];
  return fs
    .readdirSync(CASES_DIR)
    .filter((name) => (!only || name === only) && fs.existsSync(path.join(CASES_DIR, name, 'case.json')))
    .map((name) => {
      const dir = path.join(CASES_DIR, name);
      const meta = JSON.parse(fs.readFileSync(path.join(dir, 'case.json'), 'utf8'));
      if (!['math', 'physics'].includes(meta.subject) || !meta.expected || typeof meta.expected !== 'object') {
        throw new Error(`${name}/case.json needs "subject" and "expected".`);
      }
      return { name, dir, subject: meta.subject, year: Number(meta.year), season: meta.season === 'autumn' ? 'autumn' : 'spring', expected: meta.expected };
    });
}

/** Points per main task, with subtasks (2.1, 2.2) summed. */
function scoresByTask(exam: GradedExam): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of exam.tasks) {
    const main = String(parseInt(t.taskId, 10));
    out[main] = (out[main] || 0) + t.score;
  }
  return out;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const round = (x: number, digits = 2) => Math.round(x * 10 ** digits) / 10 ** digits;

async function main() {
  const repeats = Math.max(1, Number(arg('repeats')) || 3);
  const cases = loadCases(arg('case'));
  if (cases.length === 0) {
    console.error(`No evaluation cases found in ${CASES_DIR}. See the header of scripts/eval.ts for the layout.`);
    process.exit(1);
  }
  // One grading per repeat, so repeats are comparable and their spread is the grader's own variance.
  process.env.GRADING_RUNS = '1';
  const provider = activeProvider();
  console.log(`Provider: ${provider}. ${cases.length} case(s), ${repeats} repeat(s) each.\n`);

  const report: any = { provider, repeats, startedAt: new Date().toISOString(), cases: [] };
  const allErrors: number[] = [];
  const allSpreads: number[] = [];

  for (const c of cases) {
    const studentFile = findFile(c.dir, 'submission');
    if (!studentFile) throw new Error(`${c.name}: submission file is missing.`);
    const runs: { scores: Record<string, number>; cost: number; seconds: number; flagged: string[] }[] = [];

    for (let i = 0; i < repeats; i++) {
      const started = Date.now();
      const exam = await gradeExam({
        subject: c.subject,
        year: c.year,
        season: c.season,
        ytlFile: findFile(c.dir, 'hvp'),
        examFile: findFile(c.dir, 'exam'),
        solutionFile: findFile(c.dir, 'solution'),
        studentFile,
      });
      runs.push({
        scores: scoresByTask(exam),
        cost: exam.grading?.estimatedCostUsd ?? 0,
        seconds: Math.round((Date.now() - started) / 1000),
        flagged: exam.tasks.filter((t) => t.needsReview).map((t) => t.taskId),
      });
    }

    const taskIds = [...new Set([...Object.keys(c.expected), ...runs.flatMap((r) => Object.keys(r.scores))])].sort(
      (a, b) => Number(a) - Number(b)
    );
    console.log(`=== ${c.name} (${c.subject} ${c.season} ${c.year}) ===`);
    console.log(['task', 'expected', ...runs.map((_, i) => `run${i + 1}`), 'mean|err|', 'spread'].join('\t'));

    const tasks = taskIds.map((id) => {
      // A task the grader did not report counts as 0 points; a task not in "expected" was not answered.
      const expected = c.expected[id] ?? 0;
      const got = runs.map((r) => r.scores[id] ?? 0);
      const errors = got.map((g) => Math.abs(g - expected));
      const spread = Math.max(...got) - Math.min(...got);
      allErrors.push(...errors);
      allSpreads.push(spread);
      console.log([id, c.expected[id] ?? '(none)', ...got, round(mean(errors)), spread].join('\t'));
      return { taskId: id, expected, got, meanAbsError: round(mean(errors)), spread };
    });

    const expectedTotal = Object.values(c.expected).reduce((a, b) => a + b, 0);
    const totals = runs.map((r) => Object.values(r.scores).reduce((a, b) => a + b, 0));
    console.log(`total\t${expectedTotal}\t${totals.join('\t')}`);
    console.log(
      `cost per grading ~$${round(mean(runs.map((r) => r.cost)), 4)} (first run includes reading the documents), ` +
        `time ${runs.map((r) => `${r.seconds}s`).join(', ')}` +
        (runs.some((r) => r.flagged.length) ? `, flagged for review: ${runs.map((r) => r.flagged.join('+') || '-').join(' | ')}` : '') +
        '\n'
    );
    report.cases.push({ name: c.name, expectedTotal, totals, tasks, runs });
  }

  const summary = {
    gradedTaskResults: allErrors.length,
    meanAbsErrorPerTask: round(mean(allErrors)),
    exactMatchRate: round(mean(allErrors.map((e) => (e === 0 ? 1 : 0)))),
    withinOnePointRate: round(mean(allErrors.map((e) => (e <= 1 ? 1 : 0)))),
    meanSpreadBetweenRepeats: round(mean(allSpreads)),
    tasksWithAnySpread: allSpreads.filter((s) => s > 0).length,
  };
  report.summary = summary;
  console.log('=== Summary ===');
  console.log(`Mean absolute error per task: ${summary.meanAbsErrorPerTask} p`);
  console.log(`Exact score: ${Math.round(summary.exactMatchRate * 100)} %, within 1 point: ${Math.round(summary.withinOnePointRate * 100)} %`);
  console.log(`Mean spread between repeats: ${summary.meanSpreadBetweenRepeats} p (${summary.tasksWithAnySpread} task(s) varied)`);

  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  const out = path.join(RESULTS_DIR, `${new Date().toISOString().replace(/[:.]/g, '-')}-${provider}.json`);
  fs.writeFileSync(out, JSON.stringify(report, null, 2));
  console.log(`\nSaved to ${path.relative(process.cwd(), out)}`);
}

main().catch((err) => {
  console.error('Evaluation failed:', err?.message || err);
  process.exit(1);
});
