/** progressSeries, subjectProgress and computeSkillTrends (T7). */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GradedRevisionTask, RevisionGradingResult, Subject, TaskSkill } from '@contract/types';
import samples from './__fixtures__/sample-revisions.json' with { type: 'json' };
import { PROGRESS_ROLLING_WINDOW, TREND_RULE, computeSkillTrends, progressSeries, subjectProgress } from './progress';
import { SKILLS_BY_SUBJECT } from './skills';

const sample = samples[0] as unknown as RevisionGradingResult;

/** Day n of a fixed timeline (day 0 = 2026-09-01), as an ISO date at noon. */
const day = (n: number) => new Date(Date.UTC(2026, 8, 1 + n, 12)).toISOString();

/** A one-task grade scored `score`/12 on day n. */
function grade(
  id: string,
  n: number,
  score: number,
  skills: TaskSkill[] = [{ skill: 'vectors' } as TaskSkill],
  subject: Subject = 'math',
  extra: Partial<GradedRevisionTask> = {}
): RevisionGradingResult {
  return {
    ...sample,
    id,
    createdAt: day(n),
    subject,
    totalScore: score,
    maxScore: 12,
    tasks: [{ ...sample.tasks[0], taskId: id, score, maxScore: 12, skills, ...extra }],
  };
}

test('progressSeries: one point per graded task, oldest first, with a rolling average over 5', () => {
  assert.equal(PROGRESS_ROLLING_WINDOW, 5);
  // Scores 0, 12, 6, 6, 12, 0 /12 → 0, 100, 50, 50, 100, 0 %, given newest first like the server does.
  const grades = [0, 12, 6, 6, 12, 0].map((s, i) => grade(`g${i}`, i, s)).reverse();
  const points = progressSeries(grades, 'math');
  assert.deepEqual(
    points.map((p) => p.revisionId),
    ['g0', 'g1', 'g2', 'g3', 'g4', 'g5']
  );
  assert.deepEqual(
    points.map((p) => p.percentage),
    [0, 100, 50, 50, 100, 0]
  );
  // The 6th point drops the 1st from its window: (100 + 50 + 50 + 100 + 0) / 5 = 60.
  assert.deepEqual(
    points.map((p) => p.rollingAverage),
    [0, 50, 50, 50, 60, 60]
  );
  assert.equal(points[0].date, day(0));
  // Rounded to 0.1: 5/12 = 41.666… %.
  assert.equal(progressSeries([grade('x', 0, 5)])[0].percentage, 41.7);
});

test('progressSeries filters by subject and counts each task once', () => {
  const physics = grade('p', 1, 12, [{ skill: 'mechanics' } as TaskSkill], 'physics');
  const noSubject = { ...grade('m', 2, 6), subject: undefined }; // older grades: math
  const skipped = grade('n', 3, 0, [], 'math', { status: 'not_attempted' });
  const undated = { ...grade('u', 4, 12), createdAt: 'later' };
  assert.deepEqual(
    progressSeries([physics, noSubject, skipped, undated], 'math').map((p) => p.revisionId),
    ['m']
  );
  assert.deepEqual(
    progressSeries([physics, noSubject], 'all').map((p) => p.revisionId),
    ['p', 'm']
  );
  assert.deepEqual(
    subjectProgress([physics, noSubject]).map((s) => [s.subject, s.points.length]),
    [
      ['math', 1],
      ['physics', 1],
      ['chemistry', 0],
    ]
  );

  // A regrade: earlier attempts are no points; two saved grades of one Valkolakki task are one point.
  const v = (id: string, n: number, score: number): RevisionGradingResult => ({
    ...grade(id, n, score, [{ skill: 'vectors' } as TaskSkill], 'math', { taskId: '5' }),
    source: 'valkolakki',
    examKey: 'valkolakki:matematiikka-pitka/kevat-2025',
    attempts: [{ createdAt: day(0), totalScore: 0, maxScore: 12 }],
  });
  assert.deepEqual(
    progressSeries([v('new', 2, 12), v('old', 1, 3)]).map((p) => [p.revisionId, p.percentage]),
    [['new', 100]]
  );

  // An older multi-task grade: one point per task.
  const multi = grade('multi', 0, 18);
  multi.tasks = [
    { ...multi.tasks[0], taskId: '1', score: 6, maxScore: 6 },
    { ...multi.tasks[0], taskId: '2', score: 0, maxScore: 6 },
  ];
  assert.deepEqual(
    progressSeries([multi]).map((p) => [p.revisionId, p.percentage, p.rollingAverage]),
    [
      ['multi', 100, 100],
      ['multi', 0, 50],
    ]
  );
  assert.deepEqual(progressSeries([]), []);
});

const trendOf = (grades: RevisionGradingResult[], skill = 'vectors', now?: string) =>
  computeSkillTrends(grades, 'math', now).find((t) => t.skill === skill)!;

test('computeSkillTrends gives one trend per skill of the subject', () => {
  assert.deepEqual(TREND_RULE, { windowDays: 30, minPointsPerWindow: 2, minChange: 10 });
  const trends = computeSkillTrends([grade('a', 0, 6)], 'math');
  assert.deepEqual(
    trends.map((t) => t.skill),
    [...SKILLS_BY_SUBJECT.math]
  );
  assert.ok(trends.every((t) => t.subject === 'math'));
  assert.equal(computeSkillTrends([], 'all').length, 11 + 13 + 11);
  const geometry = trends.find((t) => t.skill === 'geometry')!;
  assert.deepEqual(geometry.points, []);
  assert.equal(geometry.direction, 'insufficient_data');
  assert.equal(geometry.change, 0);
  // Tags outside the subject's keys are ignored, as in computeSkillStatistics.
  assert.ok(
    computeSkillTrends([grade('a', 0, 6, [{ skill: 'mechanics' } as TaskSkill])], 'math').every((t) => !t.points.length)
  );
});

test('direction compares the last 30 days with the 30 before', () => {
  // Days 0 and 5: 25 %; days 40 and 50: 75 %. Reference: the newest task (day 50) → windows (20, 50] and (−10, 20].
  const up = [grade('a', 0, 3), grade('b', 5, 3), grade('c', 40, 9), grade('d', 50, 9)];
  const t = trendOf(up);
  assert.equal(t.direction, 'up');
  assert.equal(t.recentAverage, 75);
  assert.equal(t.recentCount, 2);
  assert.equal(t.previousAverage, 25);
  assert.equal(t.previousCount, 2);
  assert.deepEqual(
    t.points.map((p) => p.percentage),
    [25, 25, 75, 75]
  );
  // change = last rolling average − first = 50 − 25.
  assert.equal(t.change, 25);

  const down = [grade('a', 0, 9), grade('b', 5, 9), grade('c', 40, 3), grade('d', 50, 3)];
  assert.equal(trendOf(down).direction, 'down');
  assert.equal(trendOf(down).change, -25);

  // A change below 10 points is flat.
  const small = [grade('a', 0, 6), grade('b', 5, 6), grade('c', 40, 7), grade('d', 50, 7)];
  assert.equal(trendOf(small).direction, 'flat');
});

test('thin evidence is flat, no evidence in a window is insufficient_data', () => {
  // Only one task in the earlier window: flat, however big the difference.
  const thin = [grade('a', 5, 0), grade('c', 40, 12), grade('d', 50, 12)];
  assert.equal(trendOf(thin).direction, 'flat');
  assert.equal(trendOf(thin).previousCount, 1);
  // change is still reported: rolling averages 0, 50, 66.7.
  assert.equal(trendOf(thin).change, 66.7);

  // Nothing in the earlier window: insufficient_data, change 0.
  const recentOnly = [grade('c', 40, 0), grade('d', 50, 12)];
  assert.equal(trendOf(recentOnly).direction, 'insufficient_data');
  assert.equal(trendOf(recentOnly).change, 0);
  assert.equal(trendOf(recentOnly).previousAverage, null);

  // Tasks older than 60 days are in points but in neither window.
  const old = [grade('a', -100, 0), grade('b', -90, 0), grade('c', 40, 12), grade('d', 50, 12)];
  assert.equal(trendOf(old).points.length, 4);
  assert.equal(trendOf(old).direction, 'insufficient_data');
});

test('the reference date is the newest task of the filter, or now when given', () => {
  // The newest math task is day 50, even if vectors' newest is day 40: windows (20, 50] and (−10, 20].
  const grades = [
    grade('a', 0, 3),
    grade('b', 5, 3),
    grade('c', 25, 9),
    grade('d', 40, 9),
    grade('z', 50, 6, [{ skill: 'algebra' } as TaskSkill]),
  ];
  assert.equal(trendOf(grades).direction, 'up');
  // A physics grade doesn't move the math reference date.
  const withPhysics = [...grades, grade('p', 200, 6, [{ skill: 'mechanics' } as TaskSkill], 'physics')];
  assert.equal(trendOf(withPhysics).direction, 'up');
  // With now = day 100 both windows ((70, 100] and (40, 70]) are empty.
  assert.equal(trendOf(grades, 'vectors', day(100)).direction, 'insufficient_data');
  // An invalid now falls back to the newest task.
  assert.equal(trendOf(grades, 'vectors', 'soon').direction, 'up');
});

test("a skill's points use its own score (skillScoreForTask), like the Skills averages", () => {
  // 6/12 = 50 %: strong → 80, weak → 40.
  const g = grade('a', 0, 6, [
    { skill: 'calculus', performance: 'strong' },
    { skill: 'algebra', performance: 'weak' },
    { skill: 'calculus', performance: 'weak' },
  ]);
  assert.deepEqual(
    trendOf([g], 'calculus').points.map((p) => [p.percentage, p.revisionId]),
    [[80, 'a']]
  );
  assert.equal(trendOf([g], 'algebra').points[0].percentage, 40);
});
