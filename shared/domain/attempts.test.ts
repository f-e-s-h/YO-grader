/** attemptHistory, attemptSummary (T2) and latestGradePerTask. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { RevisionGradingResult } from '@contract/types';
import samples from './__fixtures__/sample-revisions.json' with { type: 'json' };
import { answeredAt, attemptHistory, attemptSummary, latestGradePerTask, valkolakkiTaskKey } from './attempts';

const sample = samples[0] as unknown as RevisionGradingResult;

test('a grade without attempts has one attempt: itself', () => {
  assert.deepEqual(attemptHistory(sample), [{ createdAt: sample.createdAt, totalScore: 12, maxScore: 12 }]);
  assert.equal(attemptSummary(sample), '12 p');
});

test('attemptHistory lists the earlier attempts oldest first, then the current grade', () => {
  const revision: RevisionGradingResult = {
    ...sample,
    createdAt: '2026-09-05T00:00:00.000Z',
    totalScore: 9,
    attempts: [
      { createdAt: '2026-09-03T00:00:00.000Z', totalScore: 7, maxScore: 12 },
      { createdAt: '2026-09-01T00:00:00.000Z', totalScore: 4, maxScore: 12 },
      { createdAt: 'not a date', totalScore: 5.5, maxScore: 12 },
      { createdAt: '2026-09-02T00:00:00.000Z', totalScore: NaN, maxScore: 12 },
      null as any,
    ],
  };
  assert.deepEqual(attemptHistory(revision), [
    { createdAt: '2026-09-01T00:00:00.000Z', totalScore: 4, maxScore: 12 },
    { createdAt: '2026-09-03T00:00:00.000Z', totalScore: 7, maxScore: 12 },
    { createdAt: 'not a date', totalScore: 5.5, maxScore: 12 },
    { createdAt: '2026-09-05T00:00:00.000Z', totalScore: 9, maxScore: 12 },
  ]);
  assert.equal(attemptSummary(revision), '4 → 7 → 5,5 → 9 p');
  // The input is not changed.
  assert.equal(revision.attempts![0].totalScore, 7);
  // The current grade is last even if an earlier attempt has a later date (clock change).
  const skewed = { ...revision, attempts: [{ createdAt: '2027-01-01T00:00:00.000Z', totalScore: 1, maxScore: 12 }] };
  assert.deepEqual(
    attemptHistory(skewed).map((a) => a.totalScore),
    [1, 9]
  );
});

test('latestGradePerTask keeps the newest grade of each Valkolakki task, in input order', () => {
  const v = (id: string, createdAt: string, taskId = '3', examKey = 'valkolakki:fysiikka/kevat-2025') =>
    ({
      ...sample,
      id,
      createdAt,
      source: 'valkolakki',
      examKey,
      tasks: [{ ...sample.tasks[0], taskId }],
    }) as RevisionGradingResult;
  const a = v('a', '2026-09-01T00:00:00.000Z');
  const b = v('b', '2026-09-03T00:00:00.000Z');
  const c = v('c', '2026-09-02T00:00:00.000Z', '4');
  const d = v('d', '2026-09-01T00:00:00.000Z', '3', 'valkolakki:fysiikka/syksy-2024');
  const upload = { ...sample, id: 'u' };
  assert.equal(valkolakkiTaskKey(a), 'valkolakki:fysiikka/kevat-2025#3');
  assert.equal(valkolakkiTaskKey(upload), undefined);
  assert.deepEqual(
    latestGradePerTask([a, upload, c, b, d, upload]).map((g) => g.id),
    ['u', 'c', 'b', 'd', 'u']
  );
  // Same date: the first one wins. A grade without a valid date loses to one with a date.
  const a2 = { ...a, id: 'a2' };
  assert.deepEqual(
    latestGradePerTask([a, a2]).map((g) => g.id),
    ['a']
  );
  const undated = { ...b, id: 'x', createdAt: '' };
  assert.deepEqual(
    latestGradePerTask([undated, a]).map((g) => g.id),
    ['a']
  );
});

test('T22: grading the same answer again keeps the date of its first grade', () => {
  const at = (day: number, answerChanged?: boolean) => ({
    createdAt: `2026-09-0${day}T00:00:00.000Z`,
    totalScore: 4,
    maxScore: 12,
    ...(answerChanged === undefined ? {} : { answerChanged }),
  });
  const answered = (attempts: ReturnType<typeof at>[]) =>
    answeredAt({ ...sample, createdAt: '2026-09-09T00:00:00.000Z', attempts }).slice(8, 10);
  assert.equal(answered([]), '09');
  assert.equal(answered([at(1, true)]), '09');
  assert.equal(answered([at(1)]), '09', 'not known: a new answer');
  assert.equal(answered([at(1, true), at(3, false), at(5, false)]), '03');
  assert.equal(answered([at(1, false), at(3, true)]), '09');
});
