/** computeSkillStatistics, SKILL_THRESHOLDS / classifySkill (S3) and the per-skill score with recency weights (S4). */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GradedRevisionTask, RevisionGradingResult, TaskSkill, SkillEvidenceItem } from '@contract/types';
import samples from './__fixtures__/sample-revisions.json' with { type: 'json' };
import {
  SKILL_THRESHOLDS,
  classifySkill,
  computeSkillStatistics,
  isSkillMastered,
  recencyWeight,
  skillFreshness,
  skillScoreForTask,
} from './skillStats';

const sample = samples[0] as unknown as RevisionGradingResult;

/** A copy of the fixture grade with one task's score, date and skill tags replaced. */
function grade(
  id: string,
  createdAt: string,
  score: number,
  skills: TaskSkill[],
  extra: Partial<GradedRevisionTask> = {},
  subject: RevisionGradingResult['subject'] = 'math'
): RevisionGradingResult {
  return {
    ...sample,
    id,
    createdAt,
    subject,
    totalScore: score,
    tasks: [{ ...sample.tasks[0], taskId: id, score, maxScore: 12, skills, ...extra }],
  };
}

const row = (stats: ReturnType<typeof computeSkillStatistics>, skill: string) => stats.find((s) => s.skill === skill)!;

test('the fixture grade counts for its tagged math skills', () => {
  const stats = computeSkillStatistics([sample], 'math');
  assert.equal(stats.length, 11);
  const induction = row(stats, 'induction');
  assert.equal(induction.observations, 1);
  assert.equal(induction.averagePerformance, 100);
  assert.equal(induction.statusType, 'insufficient_evidence');
  assert.equal(induction.confidence, 'Low');
  assert.equal(induction.recentEvidences[0].id, 'rev_1789388675876_whj91_task_12');
  assert.equal(induction.recentEvidences[0].sourceTitle, 'Task 12');
  assert.equal(induction.recentEvidences[0].percentage, 100);
  assert.equal(row(stats, 'algebra').observations, 1);
  // Observed skills first, unobserved after them.
  assert.deepEqual(
    stats
      .slice(0, 2)
      .map((s) => s.skill)
      .sort(),
    ['algebra', 'induction']
  );
  assert.ok(stats.slice(2).every((s) => s.observations === 0 && s.averagePerformance === 0));
  // Other subjects' filters don't see a math grade.
  assert.ok(computeSkillStatistics([sample], 'physics').every((s) => s.observations === 0));
  assert.equal(computeSkillStatistics([sample]).length, 11 + 13 + 11);
});

test('SKILL_THRESHOLDS and classifySkill are the one rule for statusType (S3)', () => {
  assert.deepEqual(SKILL_THRESHOLDS, { minEvidence: 3, weakBelow: 65, masteredFrom: 70 });
  assert.equal(classifySkill(10, 2), 'insufficient_evidence');
  assert.equal(classifySkill(100, 0), 'insufficient_evidence');
  assert.equal(classifySkill(64, 3), 'weak_performance');
  assert.equal(classifySkill(65, 3), 'solid_performance');
  assert.equal(classifySkill(69, 10), 'solid_performance');
  assert.equal(isSkillMastered(69, 10), false);
  assert.equal(isSkillMastered(70, 3), true);
  assert.equal(isSkillMastered(95, 2), false);

  const day = (n: number) => `2026-09-${String(n).padStart(2, '0')}T12:00:00.000Z`;
  const tag: TaskSkill[] = [{ skill: 'vectors' } as TaskSkill];
  const two = [grade('a', day(1), 6, tag), grade('b', day(2), 6, tag)];
  assert.equal(row(computeSkillStatistics(two, 'math'), 'vectors').statusType, 'insufficient_evidence');
  const three = [...two, grade('c', day(3), 6, tag)];
  const vectors = row(computeSkillStatistics(three, 'math'), 'vectors');
  assert.equal(vectors.averagePerformance, 50);
  assert.equal(vectors.statusType, 'weak_performance');
});

test('a skill scores by its own tag, inside the task percentage (S4)', () => {
  assert.equal(skillScoreForTask(50, 'strong'), 80);
  assert.equal(skillScoreForTask(100, 'strong'), 100);
  assert.equal(skillScoreForTask(50, 'weak'), 40);
  assert.equal(skillScoreForTask(25, 'weak'), 25);
  assert.equal(skillScoreForTask(100, 'adequate'), 80);
  assert.equal(skillScoreForTask(10, 'adequate'), 40);
  assert.equal(skillScoreForTask(55, 'adequate'), 55);
  assert.equal(skillScoreForTask(55, undefined), 55);

  // One task at 6/12: strong on calculus, weak on algebra. Before S4 both got 50 %.
  const stats = computeSkillStatistics(
    [
      grade('t', '2026-09-01T00:00:00.000Z', 6, [
        { skill: 'calculus', performance: 'strong' },
        { skill: 'algebra', performance: 'weak' },
        { skill: 'calculus', performance: 'weak' }, // a repeated tag counts once, with its first performance
      ]),
    ],
    'math'
  );
  assert.equal(row(stats, 'calculus').averagePerformance, 80);
  assert.equal(row(stats, 'calculus').observations, 1);
  assert.equal(row(stats, 'algebra').averagePerformance, 40);
  // The evidence still shows the task's own result.
  assert.equal(row(stats, 'calculus').recentEvidences[0].percentage, 50);
});

test('recent tasks weigh more, with a 60-day half-life (S4)', () => {
  const newest = Date.parse('2026-09-01T00:00:00.000Z');
  assert.equal(recencyWeight(newest, newest), 1);
  assert.equal(recencyWeight(newest - 60 * 86_400_000, newest), 0.5);
  assert.equal(recencyWeight(newest - 120 * 86_400_000, newest), 0.25);
  assert.equal(recencyWeight(NaN, newest), 1);

  // 0 % 60 days ago, 100 % today: (0.5 · 0 + 1 · 100) / 1.5 = 66.7 → 67 (unweighted: 50).
  // Untagged performance: the task percentage as is.
  const tag = [{ skill: 'geometry' } as TaskSkill];
  const stats = computeSkillStatistics(
    [grade('old', '2026-07-03T00:00:00.000Z', 0, tag), grade('new', '2026-09-01T00:00:00.000Z', 12, tag)],
    'math'
  );
  const geometry = row(stats, 'geometry');
  assert.equal(geometry.averagePerformance, 67);
  assert.equal(geometry.observations, 2);
  assert.deepEqual(
    geometry.recentEvidences.map((e) => e.id),
    ['new_task_new', 'old_task_old']
  );
});

test('evidence notes say where points were lost (S4)', () => {
  const tag: TaskSkill[] = [{ skill: 'functions', performance: 'adequate' }];
  const extra = { whatIsCorrect: 'Oikein: määrittelyjoukko.', pointsLostExplanation: 'Arvojoukko puuttuu.' };
  const stats = computeSkillStatistics(
    [
      grade('lost', '2026-09-02T00:00:00.000Z', 9, tag, extra),
      grade('full', '2026-09-01T00:00:00.000Z', 12, tag, extra),
    ],
    'math'
  );
  const [lost, full] = row(stats, 'functions').recentEvidences;
  assert.equal(lost.notes, 'Arvojoukko puuttuu.');
  assert.equal(full.notes, 'Oikein: määrittelyjoukko.');

  const noExplanation = computeSkillStatistics(
    [
      grade('x', '2026-09-02T00:00:00.000Z', 9, tag, {
        whatIsCorrect: 'Osin oikein.',
        pointsLostExplanation: undefined,
      }),
    ],
    'math'
  );
  assert.equal(row(noExplanation, 'functions').recentEvidences[0].notes, 'Osin oikein.');
});

test('skips unattempted tasks and keys stats by subject', () => {
  const physics = grade(
    'p',
    '2026-09-01T00:00:00.000Z',
    6,
    [{ skill: 'experimental_methods', performance: 'adequate' }],
    {},
    'physics'
  );
  const chemistry = grade(
    'c',
    '2026-09-01T00:00:00.000Z',
    12,
    [{ skill: 'experimental_methods', performance: 'strong' }],
    {},
    'chemistry'
  );
  const skipped = grade(
    's',
    '2026-09-01T00:00:00.000Z',
    0,
    [{ skill: 'experimental_methods', performance: 'weak' }],
    { status: 'not_attempted' },
    'physics'
  );
  const stats = computeSkillStatistics([physics, chemistry, skipped]);
  const lab = stats.filter((s) => s.skill === 'experimental_methods');
  assert.deepEqual(
    lab.map((s) => [s.subject, s.observations, s.averagePerformance]),
    [
      ['physics', 1, 50],
      ['chemistry', 1, 100],
    ]
  );
});

test('each task counts once, with its latest grade only (T2)', () => {
  const tag: TaskSkill[] = [{ skill: 'vectors' } as TaskSkill];
  const valkolakki = (id: string, createdAt: string, score: number): RevisionGradingResult => ({
    ...grade(id, createdAt, score, tag, { taskId: '3' }),
    source: 'valkolakki',
    examKey: 'valkolakki:matematiikka-pitka/kevat-2025',
  });

  // A regrade on the server: the replaced grades are only `attempts`, never tasks.
  const regraded: RevisionGradingResult = {
    ...valkolakki('new', '2026-09-03T00:00:00.000Z', 12),
    attempts: [
      { createdAt: '2026-09-01T00:00:00.000Z', totalScore: 0, maxScore: 12 },
      { createdAt: '2026-09-02T00:00:00.000Z', totalScore: 6, maxScore: 12 },
    ],
  };
  let vectors = row(computeSkillStatistics([regraded], 'math'), 'vectors');
  assert.equal(vectors.observations, 1);
  assert.equal(vectors.averagePerformance, 100);

  // Two saved grades of the same task (e.g. two merged backups): only the newest counts, in any order.
  const old = valkolakki('old', '2026-09-01T00:00:00.000Z', 0);
  for (const list of [
    [old, regraded],
    [regraded, old],
  ]) {
    vectors = row(computeSkillStatistics(list, 'math'), 'vectors');
    assert.equal(vectors.observations, 1);
    assert.equal(vectors.averagePerformance, 100);
    assert.deepEqual(
      vectors.recentEvidences.map((e) => e.id),
      ['new_task_3']
    );
  }

  // Different tasks, or the same task id in another exam, still count separately.
  const otherExam = { ...old, id: 'other', examKey: 'valkolakki:matematiikka-pitka/syksy-2024' };
  const otherTask = valkolakki('t4', '2026-09-01T00:00:00.000Z', 6);
  otherTask.tasks = [{ ...otherTask.tasks[0], taskId: '4' }];
  assert.equal(row(computeSkillStatistics([regraded, otherExam, otherTask], 'math'), 'vectors').observations, 3);
  // Grades that aren't from Valkolakki are never merged.
  assert.equal(
    row(
      computeSkillStatistics(
        [grade('a', '2026-09-01T00:00:00.000Z', 6, tag), grade('b', '2026-09-02T00:00:00.000Z', 6, tag)],
        'math'
      ),
      'vectors'
    ).observations,
    2
  );
});

test('S11: a skill is stale when its newest task is over 45 days old', () => {
  const stat = (...dates: string[]) => ({ recentEvidences: dates.map((date) => ({ date }) as SkillEvidenceItem) });
  const now = new Date('2026-12-28T12:00:00Z');
  assert.deepEqual(skillFreshness(stat('2026-10-01T12:00:00Z', '2026-12-26T11:00:00Z'), now), {
    days: 2,
    stale: false,
  });
  assert.deepEqual(skillFreshness(stat('2026-11-13T12:00:00Z'), now), { days: 45, stale: false });
  assert.deepEqual(skillFreshness(stat('2026-11-12T12:00:00Z'), now), { days: 46, stale: true });
  assert.deepEqual(skillFreshness(stat('2027-01-02T12:00:00Z'), now), { days: 0, stale: false });
  assert.equal(skillFreshness(stat(), now), null);
});
