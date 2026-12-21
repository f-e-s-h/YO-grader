/** practiceQueue, masteredTasks and newestGrades. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { RevisionGradingResult, Subject, TaskSkill } from '@contract/types';
import samples from './__fixtures__/sample-revisions.json' with { type: 'json' };
import { PRACTICE_RULE, masteredTasks, newestGrades, practiceQueue } from './practiceQueue';

const sample = samples[0] as unknown as RevisionGradingResult;

let counter = 0;
function grade(
  score: number,
  max: number,
  opts: {
    subject?: Subject;
    skills?: TaskSkill[];
    day?: number;
    confidence?: RevisionGradingResult['confidence'];
    exam?: string;
    task?: string;
    attempts?: RevisionGradingResult['attempts'];
  } = {}
): RevisionGradingResult {
  counter += 1;
  const day = String(opts.day ?? counter).padStart(2, '0');
  return {
    id: `g${counter}`,
    createdAt: `2026-10-${day}T10:00:00.000Z`,
    subject: opts.subject ?? 'physics',
    totalScore: score,
    maxScore: max,
    confidence: opts.confidence ?? 'High',
    source: 'valkolakki',
    examKey: opts.exam ?? `valkolakki:fysiikka/syksy-2025`,
    tasks: [
      {
        taskId: opts.task ?? String(counter),
        score,
        maxScore: max,
        status: 'completed',
        skills: opts.skills ?? [],
        whatIsCorrect: '',
        correctApproach: '',
      },
    ],
    attempts: opts.attempts,
  };
}

const kinds = (items: ReturnType<typeof practiceQueue>) => items.map((i) => `${i.kind}:${i.grade?.id ?? '-'}`);

test('no grades, no queue', () => {
  assert.deepEqual(practiceQueue([]), []);
  assert.deepEqual(masteredTasks([]), []);
});

test('a full-point grade needs no practice and counts as mastered', () => {
  assert.deepEqual(practiceQueue([sample]), []);
  assert.deepEqual(
    masteredTasks([sample]).map((g) => g.id),
    [sample.id]
  );
});

test('tasks below the retry line are queued, lowest score first', () => {
  const a = grade(4, 15, { skills: [{ skill: 'magnetism', performance: 'weak' }] });
  const b = grade(9, 12, { skills: [{ skill: 'optics', performance: 'adequate' }] }); // 75 %: no retry
  const c = grade(7, 15, { skills: [{ skill: 'energy', performance: 'adequate' }] });
  const items = practiceQueue([a, b, c]);
  assert.deepEqual(kinds(items), ['retry:' + a.id, 'retry:' + c.id]);
  assert.equal(items[0].need, 73.3);
  assert.equal(items[0].url, 'https://valkolakki.com/yo-kokeet/fysiikka/syksy-2025');
  assert.equal(items[0].skill?.skill, 'magnetism');
  assert.equal(items[0].skill?.observations, 1);
  assert.equal(items[0].id, `retry:${a.id}`);
  assert.ok(PRACTICE_RULE.retryBelow > (9 / 15) * 100 && PRACTICE_RULE.retryBelow <= 75);
});

test('a low-confidence grade that lost points is a check, not a retry', () => {
  const unsure = grade(6, 12, { confidence: 'Low' });
  const unsureButHigh = grade(11, 12, { confidence: 'Low' });
  const unsureFull = grade(12, 12, { confidence: 'Low' });
  const items = practiceQueue([unsure, unsureButHigh, unsureFull]);
  assert.deepEqual(kinds(items), ['check:' + unsure.id, 'check:' + unsureButHigh.id]);
  assert.equal(items[0].need, 50);
});

test('a weak skill seen in two or more tasks becomes one skill item that replaces those retries', () => {
  const probability = (score: number, day: number) =>
    grade(score, 12, {
      subject: 'math',
      exam: 'valkolakki:matematiikka/kevat-2025',
      day,
      skills: [{ skill: 'probability', performance: 'weak' }],
    });
  const p1 = probability(5, 3);
  const p2 = probability(7, 5);
  const other = grade(5, 15, { skills: [{ skill: 'thermodynamics', performance: 'adequate' }], day: 4 });
  const items = practiceQueue([p1, p2, other]);
  const skillItem = items.find((i) => i.kind === 'skill');
  assert.ok(skillItem);
  assert.equal(skillItem.id, 'skill:math:probability');
  assert.equal(skillItem.subject, 'math');
  assert.equal(skillItem.skill?.observations, 2);
  assert.equal(skillItem.grade?.id, p2.id, 'the newest task of the skill');
  assert.equal(skillItem.need, 100 - skillItem.skill!.averagePerformance);
  assert.equal(skillItem.url, undefined);
  // The two probability tasks are not queued on their own; the physics task is.
  assert.deepEqual(
    items.filter((i) => i.kind !== 'skill').map((i) => i.grade?.id),
    [other.id]
  );
});

test('a task whose weakest skill is a different one keeps its own retry next to the skill item', () => {
  const p1 = grade(5, 12, { subject: 'math', skills: [{ skill: 'probability', performance: 'weak' }] });
  const p2 = grade(6, 12, { subject: 'math', skills: [{ skill: 'probability', performance: 'weak' }] });
  // Also tagged probability, but its geometry is even weaker: it stays a retry for geometry.
  const mixed = grade(3, 12, {
    subject: 'math',
    skills: [
      { skill: 'probability', performance: 'adequate' },
      { skill: 'geometry', performance: 'weak' },
    ],
  });
  const items = practiceQueue([p1, p2, mixed]);
  assert.ok(items.some((i) => i.id === 'skill:math:probability'));
  const retry = items.find((i) => i.kind === 'retry');
  assert.equal(retry?.grade?.id, mixed.id);
  assert.equal(retry?.skill?.skill, 'geometry');
});

test('only the latest grade of a task counts', () => {
  const old = grade(3, 15, { task: '8', day: 1 });
  const regraded = grade(14, 15, { task: '8', day: 2 });
  assert.deepEqual(practiceQueue([old, regraded]), []);
  assert.deepEqual(
    masteredTasks([old, regraded]).map((g) => g.id),
    [regraded.id]
  );
});

test('ties go to the newer grade; grades without a maximum are skipped', () => {
  const older = grade(6, 12, { day: 1 });
  const newer = grade(6, 12, { day: 9 });
  const broken = grade(0, 0);
  assert.deepEqual(kinds(practiceQueue([older, broken, newer])), ['retry:' + newer.id, 'retry:' + older.id]);
});

test('masteredTasks and newestGrades are newest first', () => {
  const a = grade(15, 15, { day: 2 });
  const b = grade(14, 15, { day: 7 });
  const c = grade(10, 15, { day: 9 });
  assert.deepEqual(
    masteredTasks([a, b, c]).map((g) => g.id),
    [b.id, a.id]
  );
  assert.deepEqual(
    newestGrades([a, { ...c, createdAt: 'bad' }, b]).map((g) => g.id),
    [b.id, a.id, c.id]
  );
});
