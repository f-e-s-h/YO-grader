import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  InvalidGradingOutput,
  mergeGradingRuns,
  normalizeGradedTask,
  normalizeGrading,
  normalizeTaskId,
  renderGradingReport,
} from '../server/pipeline/gradingSchema';

const AUTUMN_2025 = { year: 2025, season: 'autumn' as const };

// The notes the app adds are asserted in English here; the Finnish default is covered at the end.
beforeAll(() => {
  process.env.FEEDBACK_LANGUAGE = 'en';
});
afterAll(() => {
  delete process.env.FEEDBACK_LANGUAGE;
});

const rawTask = (over: any = {}) => ({
  taskId: '2',
  title: 'Extreme values',
  attempted: true,
  skill: 'calculus',
  maxScore: 12,
  criteria: [
    { description: 'Derivative', maxPoints: 2, awardedPoints: 2, comment: 'ok' },
    { description: 'Zeros', maxPoints: 3, awardedPoints: 3 },
    { description: 'Values', maxPoints: 4, awardedPoints: 2, comment: 'endpoints missing' },
    { description: 'Justification', maxPoints: 1, awardedPoints: 0 },
    { description: 'Answer', maxPoints: 2, awardedPoints: 2 },
  ],
  adjustments: [{ reason: 'Cap of 7 p without endpoints', points: -2 }],
  score: 7,
  errors: [
    { category: 'Incomplete solution', pointsLost: 4, description: 'Endpoints not examined' },
    { category: 'missing justification', pointsLost: 1, description: 'No justification' },
  ],
  summary: 'Derivative and zeros correct; endpoints missing.',
  correctApproach: 'Compare f at the zeros and the endpoints.',
  confidence: 'high',
  ...over,
});

describe('normalizeGradedTask', () => {
  it('accepts a consistent task as is', () => {
    const t = normalizeGradedTask(rawTask(), 'math', AUTUMN_2025);
    expect(t).toMatchObject({ taskId: '2', score: 7, maxScore: 12, result: 'partially_correct', status: 'completed' });
    expect(t.needsReview).toBeUndefined();
    expect(t.skills).toEqual([{ skill: 'calculus', performance: 'adequate' }]);
    expect(t.errors.map((e) => e.pointsLost)).toEqual([4, 1]);
    expect(t.errors[0].category).toBe('incomplete_solution');
  });

  it('uses the sum of the scoring items when the stated score disagrees, and says so', () => {
    const t = normalizeGradedTask(rawTask({ score: 10 }), 'math', AUTUMN_2025);
    expect(t.score).toBe(7);
    expect(t.needsReview).toBe(true);
    expect(t.reviewReasons!.join(' ')).toContain('stated 10 p');
  });

  it('flags scoring items that do not add up to the task maximum', () => {
    const raw = rawTask();
    raw.criteria.pop();
    const t = normalizeGradedTask(raw, 'math', AUTUMN_2025);
    expect(t.reviewReasons!.join(' ')).toContain('add up to 10 p');
  });

  it('clamps awarded points to each item and the task score to its range', () => {
    const t = normalizeGradedTask(
      rawTask({ criteria: [{ description: 'All', maxPoints: 12, awardedPoints: 15 }], adjustments: [{ reason: 'bonus', points: 5 }], score: 12 }),
      'math',
      AUTUMN_2025
    );
    expect(t.score).toBe(12);
    const low = normalizeGradedTask(
      rawTask({ criteria: [{ description: 'All', maxPoints: 12, awardedPoints: 1 }], adjustments: [{ reason: 'deduction', points: -5 }], score: 0 }),
      'math',
      AUTUMN_2025
    );
    expect(low.score).toBe(0);
  });

  it('limits the task maximum to the examination structure', () => {
    const t = normalizeGradedTask(rawTask({ taskId: '9', maxScore: 25, criteria: [{ description: 'All', maxPoints: 25, awardedPoints: 25 }], score: 25 }), 'physics');
    expect(t.maxScore).toBe(20);
    expect(t.score).toBe(20);
    expect(t.needsReview).toBe(true);
  });

  it('rebuilds the error list from the scoring items when the model list does not account for the lost points', () => {
    const t = normalizeGradedTask(rawTask({ errors: [{ category: 'x', pointsLost: 1, description: 'only one' }] }), 'math', AUTUMN_2025);
    expect(t.errors.reduce((s, e) => s + e.pointsLost, 0)).toBe(5);
  });

  it('gives an unattempted task zero points and no errors', () => {
    const t = normalizeGradedTask(rawTask({ attempted: false, score: 3 }), 'math', AUTUMN_2025);
    expect(t).toMatchObject({ score: 0, status: 'not_attempted', result: null, errors: [] });
  });

  it('maps unknown skills to a canonical one and low confidence to a review note', () => {
    const t = normalizeGradedTask(rawTask({ skill: 'derivaatta', confidence: 'low', confidenceNote: 'Handwriting unclear on page 2.' }), 'math', AUTUMN_2025);
    expect(t.skills[0].skill).toBe('calculus');
    expect(t.confidence).toBe('Low');
    expect(t.reviewReasons).toContain('Handwriting unclear on page 2.');
  });

  it('accepts a score without scoring items but marks it as unchecked', () => {
    const t = normalizeGradedTask(rawTask({ criteria: [], adjustments: [], score: 9 }), 'math', AUTUMN_2025);
    expect(t.score).toBe(9);
    expect(t.needsReview).toBe(true);
  });

  it('rejects a task with neither score nor scoring items, or without a number', () => {
    expect(() => normalizeGradedTask(rawTask({ criteria: [], score: undefined }), 'math')).toThrow(InvalidGradingOutput);
    expect(() => normalizeGradedTask(rawTask({ taskId: 'intro' }), 'math')).toThrow(InvalidGradingOutput);
  });
});

describe('normalizeGrading', () => {
  it('sorts tasks numerically and rejects duplicates and missing lists', () => {
    const g = normalizeGrading({ tasks: [rawTask({ taskId: '10' }), rawTask({ taskId: 'Tehtävä 2' })] }, 'math', AUTUMN_2025);
    expect(g.tasks.map((t) => t.taskId)).toEqual(['2', '10']);
    expect(() => normalizeGrading({ tasks: [rawTask(), rawTask()] }, 'math')).toThrow(/twice/);
    expect(() => normalizeGrading({ result: 'ok' }, 'math')).toThrow(/tasks/);
  });

  it('normalizes task ids', () => {
    expect(normalizeTaskId('Task 3.')).toBe('3');
    expect(normalizeTaskId('2.1')).toBe('2.1');
    expect(normalizeTaskId(7)).toBe('7');
    expect(normalizeTaskId('4B')).toBe('4b');
    expect(normalizeTaskId('none')).toBe('');
  });
});

describe('mergeGradingRuns', () => {
  const run = (scores: Record<string, number>) =>
    Object.entries(scores).map(([taskId, score]) =>
      normalizeGradedTask(rawTask({ taskId, criteria: [{ description: 'All', maxPoints: 12, awardedPoints: score }], adjustments: [], score, errors: [] }), 'math', AUTUMN_2025)
    );

  it('keeps agreeing runs without a review note', () => {
    const merged = mergeGradingRuns([run({ '1': 10, '2': 7 }), run({ '1': 10, '2': 8 })]);
    expect(merged.map((t) => [t.taskId, t.score, t.needsReview])).toEqual([
      ['1', 10, undefined],
      ['2', 7, undefined],
    ]);
    expect(merged[1].runScores).toEqual([7, 8]);
  });

  it('flags a task when runs differ by more than one point and shows the middle value', () => {
    const merged = mergeGradingRuns([run({ '1': 4 }), run({ '1': 9 }), run({ '1': 10 })]);
    expect(merged[0].score).toBe(9);
    expect(merged[0].needsReview).toBe(true);
    expect(merged[0].reviewReasons!.join(' ')).toContain('4, 9, 10');
  });

  it('flags a task that only some runs found', () => {
    const merged = mergeGradingRuns([run({ '1': 12, '7': 6 }), run({ '1': 12 })]);
    const seven = merged.find((t) => t.taskId === '7')!;
    expect(seven.needsReview).toBe(true);
    expect(seven.reviewReasons!.join(' ')).toContain('1 of 2');
  });
});

describe('renderGradingReport', () => {
  it('lists scores, scoring items and adjustments', () => {
    const report = renderGradingReport([normalizeGradedTask(rawTask(), 'math', AUTUMN_2025)]);
    expect(report).toContain('## Task 2: Extreme values');
    expect(report).toContain('Score: 7 / 12');
    expect(report).toContain('- 2 / 4 p: Values (endpoints missing)');
    expect(report).toContain('- -2 p: Cap of 7 p without endpoints');
  });
});

describe('feedback language', () => {
  it('writes the app notes and the report in Finnish by default', () => {
    delete process.env.FEEDBACK_LANGUAGE;
    try {
      const t = normalizeGradedTask(rawTask({ score: 10 }), 'math', AUTUMN_2025);
      expect(t.reviewReasons![0]).toBe('Malli ilmoitti pistemääräksi 10 p, mutta sen pisteytyskohdista kertyy 7 p. Käytössä on laskettu arvo.');
      const report = renderGradingReport([t]);
      expect(report).toContain('## Tehtävä 2: Extreme values');
      expect(report).toContain('Pisteet: 7 / 12');
      expect(report).toContain('### Pisteytyskohdat');
      expect(report).toContain('Arvion varmuus: korkea');
      const two = mergeGradingRuns([
        [normalizeGradedTask(rawTask({ criteria: [{ description: 'Kaikki', maxPoints: 12, awardedPoints: 4 }], adjustments: [], score: 4 }), 'math')],
        [normalizeGradedTask(rawTask({ criteria: [{ description: 'Kaikki', maxPoints: 12, awardedPoints: 9 }], adjustments: [], score: 9 }), 'math')],
      ]);
      expect(two[0].score).toBe(4);
      expect(two[0].reviewReasons!.join(' ')).toContain('4, 9 p. Näytetään pienempi arvo.');
    } finally {
      process.env.FEEDBACK_LANGUAGE = 'en';
    }
  });
});
