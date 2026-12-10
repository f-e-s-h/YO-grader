/** Offline checks for the eval runner (PT3): the committed cases are valid and the MAE is right. No API calls. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { meanAbsoluteErrors, validateCase, type EvalCase } from './run';

const casesDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'cases');

test('eval: every committed case is valid', () => {
  const files = readdirSync(casesDir).filter((f) => f.endsWith('.json'));
  assert.ok(files.length >= 2);
  for (const file of files) {
    const result = validateCase(JSON.parse(readFileSync(path.join(casesDir, file), 'utf8')));
    assert.ok(!Array.isArray(result), `${file}: ${Array.isArray(result) ? result.join('; ') : ''}`);
  }
});

test('eval: validateCase reports missing and out-of-range fields', () => {
  const problems = validateCase({ subject: 'biology', questionId: '', maxScore: 6, trueScore: 7 });
  assert.ok(Array.isArray(problems));
  assert.ok(problems.some((p) => p.startsWith('subject')));
  assert.ok(problems.some((p) => p.startsWith('questionId')));
  assert.ok(problems.includes('trueScore exceeds maxScore'));
});

test('eval: mean absolute error per subject, math split by level, failures not counted', () => {
  const base = { questionId: '1', questionText: '', answerText: 'a', hvpText: 'h', maxScore: 12, source: 'test' };
  const c = (subject: EvalCase['subject'], trueScore: number, mathLevel?: 'pitka' | 'lyhyt'): EvalCase => ({
    ...base,
    subject,
    mathLevel,
    trueScore,
  });
  const mae = meanAbsoluteErrors([
    { file: 'a', evalCase: c('physics', 10), score: 12 },
    { file: 'b', evalCase: c('physics', 10), score: 9 },
    { file: 'c', evalCase: c('physics', 10), error: 'boom' },
    { file: 'd', evalCase: c('math', 6, 'lyhyt'), score: 6 },
    { file: 'e', evalCase: c('math', 6), score: 2 },
  ]);
  assert.deepEqual(mae.get('physics'), { mae: 1.5, n: 2, failed: 1 });
  assert.deepEqual(mae.get('math (lyhyt)'), { mae: 0, n: 1, failed: 0 });
  assert.deepEqual(mae.get('math (pitka)'), { mae: 4, n: 1, failed: 0 });
});
