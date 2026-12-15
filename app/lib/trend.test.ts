import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { RevisionGradingResult } from '@contract/types';
import { computeSkillTrends } from '@domain/progress';
import { trendDelta } from './trend';

const DAY = 24 * 60 * 60 * 1000;
const NEWEST = Date.parse('2026-12-01T12:00:00.000Z');

/** One algebra task scored `score` / 10, graded `daysAgo` days before NEWEST. */
function grade(id: string, daysAgo: number, score: number): RevisionGradingResult {
  return {
    id,
    createdAt: new Date(NEWEST - daysAgo * DAY).toISOString(),
    subject: 'math',
    totalScore: score,
    maxScore: 10,
    confidence: 'High',
    tasks: [
      {
        taskId: '1',
        score,
        maxScore: 10,
        status: 'completed',
        skills: [{ skill: 'algebra', performance: 'adequate' }],
        whatIsCorrect: '',
        correctApproach: '',
      },
    ],
  };
}

test('T7: the number by a trend arrow has the arrow’s sign, even when the contract’s change points the other way', () => {
  // Strong long ago (80 %), weak 30–60 days ago (40 %), better in the last 30 days (60 %).
  const grades = [
    grade('a', 80, 8),
    grade('b', 70, 8),
    grade('c', 45, 4),
    grade('d', 35, 4),
    grade('e', 10, 6),
    grade('f', 0, 6),
  ];
  const algebra = computeSkillTrends(grades, 'math').find((t) => t.skill === 'algebra')!;
  assert.equal(algebra.direction, 'up');
  // The contract's change spans every point (80 → 56): negative, although the skill is going up.
  assert.ok(algebra.change < 0, `change ${algebra.change}`);
  assert.equal(trendDelta(algebra), 20);
});

test('T7: no number without both 30-day windows', () => {
  const algebra = computeSkillTrends([grade('a', 1, 6), grade('b', 0, 6)], 'math').find((t) => t.skill === 'algebra')!;
  assert.equal(algebra.direction, 'insufficient_data');
  assert.equal(trendDelta(algebra), null);
});
