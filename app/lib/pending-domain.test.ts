import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GradedRevisionTask, RevisionGradingResult } from '@contract/types';
import { attemptHistory, computeSkillTrends, errorClassLabel, progressSeries, toErrorClass } from './pending-domain';

function task(score: number, maxScore: number, skill = 'algebra'): GradedRevisionTask {
  return {
    taskId: '1',
    score,
    maxScore,
    status: 'completed',
    skills: [{ skill, performance: 'adequate' }],
    whatIsCorrect: '',
    correctApproach: '',
  };
}

function grade(id: string, createdAt: string, score: number, extra: Partial<RevisionGradingResult> = {}) {
  return {
    id,
    createdAt,
    subject: 'math',
    totalScore: score,
    maxScore: 10,
    tasks: [task(score, 10)],
    confidence: 'High',
    ...extra,
  } as RevisionGradingResult;
}

test('progressSeries: one point per grade of the subject, oldest first, with a rolling average', () => {
  const grades = [
    grade('c', '2026-03-01', 9),
    grade('a', '2026-01-01', 3),
    grade('b', '2026-02-01', 6),
    grade('p', '2026-02-15', 1, { subject: 'physics' }),
    grade('bad', 'not a date', 1),
  ];
  const points = progressSeries(grades, 'math');
  assert.deepEqual(
    points.map((p) => [p.revisionId, p.percentage, p.rollingAverage]),
    [
      ['a', 30, 30],
      ['b', 60, 45],
      ['c', 90, 60],
    ]
  );
  assert.equal(progressSeries(grades, 'chemistry').length, 0);
});

test('computeSkillTrends: up, flat and too few points', () => {
  const up = [grade('a', '2026-01-01', 2), grade('b', '2026-02-01', 5), grade('c', '2026-03-01', 10)];
  const algebra = computeSkillTrends(up, 'math').find((t) => t.skill === 'algebra')!;
  assert.equal(algebra.points.length, 3);
  assert.equal(algebra.direction, 'up');
  assert.ok(algebra.change > 0);

  const two = computeSkillTrends(up.slice(0, 2), 'math').find((t) => t.skill === 'algebra')!;
  assert.equal(two.direction, 'insufficient_data');
  assert.equal(two.change, 0);

  const flat = [grade('a', '2026-01-01', 6), grade('b', '2026-02-01', 6), grade('c', '2026-03-01', 6)];
  assert.equal(computeSkillTrends(flat, 'math').find((t) => t.skill === 'algebra')!.direction, 'flat');
});

test('errorClassLabel: every ErrorClass in fi and en; old values shown readably', () => {
  assert.equal(errorClassLabel('calculation_error', 'fi'), 'Laskuvirhe');
  assert.equal(errorClassLabel('calculation_error', 'en'), 'Calculation error');
  assert.equal(errorClassLabel('units_error', 'fi'), 'Yksikkövirhe');
  assert.equal(toErrorClass('Calculation Error'), 'calculation_error');
  assert.equal(toErrorClass('none'), 'None');
  assert.equal(errorClassLabel('sign_mistake', 'en'), 'Sign mistake');
});

test('attemptHistory: earlier attempts oldest first, then this grade', () => {
  const g = grade('x', '2026-03-01', 9, {
    attempts: [
      { createdAt: '2026-02-01', totalScore: 7, maxScore: 10 },
      { createdAt: '2026-01-01', totalScore: 4, maxScore: 10 },
    ],
  });
  assert.deepEqual(
    attemptHistory(g).map((a) => a.totalScore),
    [4, 7, 9]
  );
  assert.equal(attemptHistory(grade('y', '2026-01-01', 5)).length, 1);
});
