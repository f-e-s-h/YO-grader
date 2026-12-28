/** S8: points lost by error type. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { RevisionGradingResult, Subject } from '@contract/types';
import samples from './__fixtures__/sample-revisions.json' with { type: 'json' };
import { pointsLostByErrorClass } from './lostPoints';

const sample = samples[0] as unknown as RevisionGradingResult;

const grade = (
  id: string,
  score: number,
  errorClassification: string,
  subject: Subject = 'math',
  extra: Partial<RevisionGradingResult> = {}
): RevisionGradingResult => ({
  ...sample,
  id,
  subject,
  source: 'valkolakki',
  examKey: `valkolakki:${subject}/kevat-2025`,
  createdAt: '2026-10-01T12:00:00Z',
  totalScore: score,
  maxScore: 12,
  tasks: [{ ...sample.tasks[0], taskId: id, score, maxScore: 12, errorClassification: errorClassification as never }],
  ...extra,
});

test('S8: lost points per error type, most first, with their share', () => {
  const grades = [
    grade('1', 6, 'calculation_error'),
    grade('2', 9, 'calculation_error'),
    grade('3', 2, 'conceptual_error', 'physics'),
    grade('4', 11, 'None'),
    grade('5', 12, 'None'),
  ];
  assert.deepEqual(pointsLostByErrorClass(grades), [
    { errorClass: 'conceptual_error', tasks: 1, pointsLost: 10, percent: 50 },
    { errorClass: 'calculation_error', tasks: 2, pointsLost: 9, percent: 45 },
    { errorClass: 'other', tasks: 1, pointsLost: 1, percent: 5 },
  ]);
  assert.deepEqual(
    pointsLostByErrorClass(grades, 'physics').map((r) => [r.errorClass, r.percent]),
    [['conceptual_error', 100]]
  );
  assert.deepEqual(pointsLostByErrorClass([]), []);
});

test('S8: only the newest grade of a task counts, with corrected points, and `since` leaves older ones out', () => {
  const old = grade('a', 0, 'incomplete', 'math', { createdAt: '2026-08-01T12:00:00Z' });
  const newer = { ...grade('b', 8, 'units_error'), tasks: [{ ...grade('b', 8, 'units_error').tasks[0], taskId: 'a' }] };
  assert.deepEqual(
    pointsLostByErrorClass([old, newer]).map((r) => [r.errorClass, r.pointsLost]),
    [['units_error', 4]]
  );
  const corrected = { ...newer, correction: { totalScore: 11, correctedAt: '2026-10-02T12:00:00Z' } };
  assert.equal(pointsLostByErrorClass([corrected])[0].pointsLost, 1);
  assert.deepEqual(pointsLostByErrorClass([old], 'all', new Date('2026-09-01T00:00:00Z')), []);
});
