/**
 * Grading regression run (PT3). Sends every case in a folder to a RUNNING YO Grader server over HTTP
 * (POST /api/grade-answer, then polls /api/grade-answer/status/:id), and prints each case's score
 * against its trueScore and the mean absolute error per subject.
 *
 * It talks to the server only over HTTP, so it grades with exactly the prompts, model and API key
 * the server uses. Every case is one real grading call: a run costs API credits.
 *
 *   npx tsx prompts/eval/run.ts [--cases <dir>] [--server <url>] [--language fi|en]
 *
 * Defaults: --cases prompts/eval/cases, --server http://127.0.0.1:3000, --language fi.
 * The case format is described in prompts/eval/README.md.
 */

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

type Subject = 'math' | 'physics' | 'chemistry';

export interface EvalCase {
  subject: Subject;
  mathLevel?: 'pitka' | 'lyhyt';
  questionId: string;
  questionText: string;
  answerText: string;
  hvpText: string;
  hvpVersion?: string;
  maxScore: number;
  trueScore: number;
  source: string;
}

interface CaseResult {
  file: string;
  evalCase: EvalCase;
  score?: number;
  maxScore?: number;
  error?: string;
}

const POLL_INTERVAL_MS = 2000;
const CASE_TIMEOUT_MS = 5 * 60 * 1000;

function parseArgs(argv: string[]): { casesDir: string; server: string; language: 'fi' | 'en' } {
  const here = path.dirname(fileURLToPath(import.meta.url));
  let casesDir = path.join(here, 'cases');
  let server = 'http://127.0.0.1:3000';
  let language: 'fi' | 'en' = 'fi';
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const value = argv[i + 1];
    if (arg === '--help' || arg === '-h') {
      console.log('Usage: tsx prompts/eval/run.ts [--cases <dir>] [--server <url>] [--language fi|en]');
      process.exit(0);
    }
    if (arg !== '--cases' && arg !== '--server' && arg !== '--language') throw new Error(`Unknown argument: ${arg}`);
    if (value === undefined) throw new Error(`${arg} needs a value.`);
    if (arg === '--cases') casesDir = path.resolve(value);
    if (arg === '--server') server = value.replace(/\/+$/, '');
    if (arg === '--language') {
      if (value !== 'fi' && value !== 'en') throw new Error('--language must be fi or en.');
      language = value;
    }
    i++;
  }
  return { casesDir, server, language };
}

/** Checks one parsed case file; returns the case or a list of problems. */
export function validateCase(data: unknown): EvalCase | string[] {
  const problems: string[] = [];
  const c = data as Record<string, unknown>;
  if (!c || typeof c !== 'object' || Array.isArray(c)) return ['not a JSON object'];
  if (c.subject !== 'math' && c.subject !== 'physics' && c.subject !== 'chemistry') {
    problems.push('subject must be math, physics or chemistry');
  }
  if (c.mathLevel !== undefined && c.mathLevel !== 'pitka' && c.mathLevel !== 'lyhyt') {
    problems.push('mathLevel must be pitka or lyhyt');
  }
  for (const key of ['questionId', 'questionText', 'answerText', 'hvpText', 'source']) {
    if (typeof c[key] !== 'string' || (key !== 'questionText' && !(c[key] as string).trim())) {
      problems.push(`${key} must be a${key === 'questionText' ? '' : ' non-empty'} string`);
    }
  }
  if (c.hvpVersion !== undefined && typeof c.hvpVersion !== 'string') problems.push('hvpVersion must be a string');
  if (typeof c.maxScore !== 'number' || !(c.maxScore > 0)) problems.push('maxScore must be a positive number');
  if (typeof c.trueScore !== 'number' || c.trueScore < 0) problems.push('trueScore must be a number ≥ 0');
  else if (typeof c.maxScore === 'number' && c.trueScore > c.maxScore) problems.push('trueScore exceeds maxScore');
  return problems.length ? problems : (c as unknown as EvalCase);
}

function loadCases(dir: string): { file: string; evalCase: EvalCase }[] {
  const files = readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort();
  if (files.length === 0) throw new Error(`No .json cases in ${dir}.`);
  return files.map((file) => {
    const full = path.join(dir, file);
    let data: unknown;
    try {
      data = JSON.parse(readFileSync(full, 'utf8'));
    } catch (error) {
      throw new Error(`${full}: invalid JSON (${(error as Error).message})`);
    }
    const result = validateCase(data);
    if (Array.isArray(result)) throw new Error(`${full}: ${result.join('; ')}`);
    return { file, evalCase: result };
  });
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function gradeCase(server: string, language: 'fi' | 'en', c: EvalCase): Promise<{ score: number; max: number }> {
  const start = await fetch(`${server}/api/grade-answer`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      subject: c.subject,
      mathLevel: c.mathLevel,
      language,
      questionId: c.questionId,
      questionText: c.questionText,
      answerText: c.answerText,
      answerImages: [],
      hvpText: c.hvpText,
      hvpVersion: c.hvpVersion,
      maxScore: c.maxScore,
      examTitle: 'YO Grader eval',
    }),
  });
  const started = (await start.json().catch(() => ({}))) as { success?: boolean; jobId?: string; error?: string };
  if (!start.ok || !started.jobId) throw new Error(started.error || `POST /api/grade-answer: HTTP ${start.status}`);

  const deadline = Date.now() + CASE_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await sleep(POLL_INTERVAL_MS);
    const res = await fetch(`${server}/api/grade-answer/status/${encodeURIComponent(started.jobId)}`);
    const body = (await res.json().catch(() => ({}))) as {
      status?: string;
      error?: string;
      revision?: { totalScore?: number; maxScore?: number };
    };
    if (!res.ok) throw new Error(body.error || `status: HTTP ${res.status}`);
    if (body.status === 'failed') throw new Error(body.error || 'grading failed');
    if (body.status === 'completed') {
      const score = body.revision?.totalScore;
      if (typeof score !== 'number') throw new Error('completed job has no totalScore');
      return { score, max: body.revision?.maxScore ?? c.maxScore };
    }
  }
  throw new Error(`timed out after ${CASE_TIMEOUT_MS / 1000} s`);
}

/** Mean absolute error of score vs trueScore per subject (math split by level), over graded cases. */
export function meanAbsoluteErrors(results: CaseResult[]): Map<string, { mae: number; n: number; failed: number }> {
  const groups = new Map<string, { sum: number; n: number; failed: number }>();
  for (const r of results) {
    const c = r.evalCase;
    const key = c.subject === 'math' ? `math (${c.mathLevel ?? 'pitka'})` : c.subject;
    const g = groups.get(key) ?? { sum: 0, n: 0, failed: 0 };
    if (r.score === undefined) g.failed++;
    else {
      g.sum += Math.abs(r.score - c.trueScore);
      g.n++;
    }
    groups.set(key, g);
  }
  const out = new Map<string, { mae: number; n: number; failed: number }>();
  for (const [key, g] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
    out.set(key, { mae: g.n ? g.sum / g.n : NaN, n: g.n, failed: g.failed });
  }
  return out;
}

async function main(): Promise<void> {
  const { casesDir, server, language } = parseArgs(process.argv.slice(2));
  const cases = loadCases(casesDir);

  try {
    const health = await fetch(`${server}/api/health`);
    if (!health.ok) throw new Error(`HTTP ${health.status}`);
  } catch (error) {
    throw new Error(`No YO Grader server at ${server} (${(error as Error).message}). Start it with npm run dev.`);
  }

  console.log(`Grading ${cases.length} case(s) from ${casesDir} via ${server} (each one costs API credits).\n`);
  const results: CaseResult[] = [];
  for (const { file, evalCase } of cases) {
    const label = `${file} [${evalCase.subject}${evalCase.mathLevel ? ` ${evalCase.mathLevel}` : ''} ${evalCase.questionId}]`;
    try {
      const { score, max } = await gradeCase(server, language, evalCase);
      const diff = score - evalCase.trueScore;
      results.push({ file, evalCase, score, maxScore: max });
      console.log(
        `${label}: ${score} / ${max}, true ${evalCase.trueScore} / ${evalCase.maxScore}, diff ${diff > 0 ? '+' : ''}${diff}`
      );
    } catch (error) {
      results.push({ file, evalCase, error: (error as Error).message });
      console.log(`${label}: FAILED: ${(error as Error).message}`);
    }
  }

  console.log('\nMean absolute error per subject:');
  for (const [key, { mae, n, failed }] of meanAbsoluteErrors(results)) {
    const maeText = n ? mae.toFixed(2) : '—';
    console.log(`  ${key}: ${maeText} p over ${n} case(s)${failed ? `, ${failed} failed` : ''}`);
  }
  if (results.some((r) => r.error)) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error((error as Error).message);
    process.exit(1);
  });
}
