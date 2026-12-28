/** T20: past grade boundaries and the projected exam grade. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { RevisionGradingResult } from '@contract/types';
import samples from './__fixtures__/sample-revisions.json' with { type: 'json' };
import {
  averageBoundaries,
  EXAM_BOUNDARIES,
  EXAM_MAX_POINTS,
  EXAM_SUBJECTS,
  examSubjectOf,
  nextSeason,
  projectExam,
} from './examBoundaries';

const sample = samples[0] as unknown as RevisionGradingResult;

const grade = (
  id: string,
  score: number,
  maxScore = 12,
  extra: Partial<RevisionGradingResult> = {}
): RevisionGradingResult => ({
  ...sample,
  id,
  subject: 'physics',
  source: 'valkolakki',
  examKey: 'valkolakki:fysiikka/syksy-2025',
  totalScore: score,
  maxScore,
  tasks: [{ ...sample.tasks[0], taskId: id, score, maxScore }],
  ...extra,
});

test('T20: every sitting has six falling limits inside the exam', () => {
  for (const subject of EXAM_SUBJECTS) {
    const sittings = Object.entries(EXAM_BOUNDARIES[subject]);
    assert.ok(sittings.length >= 6, subject);
    for (const [sitting, limits] of sittings) {
      assert.match(sitting, /^20\d\d[KS]$/);
      assert.equal(limits.length, 6);
      assert.ok(limits[0] < EXAM_MAX_POINTS && limits[5] > 0, `${subject} ${sitting}`);
      limits.forEach((n, i) => assert.ok(i === 0 || n < limits[i - 1], `${subject} ${sitting}`));
    }
  }
});

test('T20: the average is of the newest three sittings of the same season', () => {
  // YTL, physics, spring: M 52 (2024), 53 (2025), 54 (2026); fall: M 44, 49, 54.
  const spring = averageBoundaries('physics', 'spring')!;
  assert.deepEqual(spring.sittings, ['2024K', '2025K', '2026K']);
  assert.equal(spring.limits.M, 53);
  const fall = averageBoundaries('physics', 'fall')!;
  assert.deepEqual(fall.sittings, ['2024S', '2025S', '2026S']);
  assert.equal(fall.limits.M, 49);
  assert.deepEqual(averageBoundaries('physics', 'fall', 1)!.limits, { L: 88, E: 68, M: 54, C: 38, B: 24, A: 17 });
});

test('T20: the projection is the share of points earned, scaled to a whole exam', () => {
  const boundaries = averageBoundaries('physics', 'spring');
  // 24 of 60 points is 40 %, so 48 of 120: over C's limit, under M's 53.
  const grades = [2, 4, 6, 6, 6].map((s, i) => grade(`${i}`, s));
  assert.deepEqual(projectExam(grades, 'physics', boundaries), { grade: 'C', points: 48, maxPoints: 120, tasks: 5 });
  assert.equal(projectExam(grades.slice(1), 'physics', boundaries), null, 'four tasks are too few');
  assert.equal(projectExam(grades, 'chemistry', averageBoundaries('chemistry', 'spring')), null);
  assert.equal(projectExam(grades, 'physics', null), null);

  // A corrected score counts, an untouched task doesn't, and a grade exactly at a limit is reached.
  const corrected = { ...grades[0], correction: { totalScore: 4.5, correctedAt: '2026-01-01T00:00:00Z' } };
  assert.equal(projectExam([corrected, ...grades.slice(1)], 'physics', boundaries)!.points, 53);
  assert.equal(projectExam([corrected, ...grades.slice(1)], 'physics', boundaries)!.grade, 'M');
  const untouched = grade('u', 0);
  untouched.tasks[0].status = 'not_attempted';
  assert.equal(projectExam([...grades, untouched], 'physics', boundaries)!.tasks, 5);
  assert.equal(
    projectExam(
      [0, 0, 0, 0, 1].map((s, i) => grade(`${i}`, s)),
      'physics',
      boundaries
    )!.grade,
    'I'
  );
});

test('T20: long and short math are told apart, and a grade that says neither is left out', () => {
  const math = (examKey?: string, mathLevel?: 'pitka' | 'lyhyt') =>
    examSubjectOf(
      grade('m', 1, 12, { subject: 'math', examKey, submission: mathLevel ? ({ mathLevel } as never) : undefined })
    );
  assert.equal(math('valkolakki:matematiikka-pitka/kevat-2025'), 'mathLong');
  assert.equal(math('valkolakki:matematiikka-lyhyt/kevat-2025'), 'mathShort');
  assert.equal(math(undefined, 'lyhyt'), 'mathShort');
  assert.equal(math(), undefined);
  assert.equal(examSubjectOf(grade('p', 1)), 'physics');
});

test('T20: the next exams are in spring from October to March, else in fall', () => {
  assert.equal(nextSeason(new Date(2026, 11, 28)), 'spring');
  assert.equal(nextSeason(new Date(2027, 2, 31)), 'spring');
  assert.equal(nextSeason(new Date(2027, 3, 1)), 'fall');
  assert.equal(nextSeason(new Date(2027, 8, 30)), 'fall');
  assert.equal(nextSeason(new Date(2027, 9, 1)), 'spring');
});
