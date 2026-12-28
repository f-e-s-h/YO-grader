/** S13: which tasks are on today's sheet. Dates are local, so the tests hold in any time zone. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { RevisionGradingResult, Subject } from '@contract/types';
import { dailySheet, sheetMinutes } from './dailySheet';

const NOW = new Date(2026, 2, 30, 9, 0); // The day after the clocks change in Finland.
const ago = (days: number, hour = 18) => new Date(2026, 2, 30 - days, hour).toISOString();
const EXAMS: Record<Subject, string> = { physics: 'fysiikka', chemistry: 'kemia', math: 'matematiikka-pitka' };

function grade(
  task: string,
  score: number,
  days: number,
  skill: string,
  more: Partial<RevisionGradingResult> & { max?: number; performance?: 'weak' | 'adequate' | 'strong' } = {}
): RevisionGradingResult {
  const { max = 6, performance = undefined as never, subject = 'physics', ...rest } = more;
  return {
    id: `id-${subject}-${task}`,
    createdAt: ago(days),
    subject,
    totalScore: score,
    maxScore: max,
    confidence: 'High',
    source: 'valkolakki',
    examKey: `valkolakki:${EXAMS[subject]}/syksy-2025`,
    tasks: [
      {
        taskId: task,
        score,
        maxScore: max,
        status: 'completed',
        skills: [{ skill, performance }],
        whatIsCorrect: '',
        correctApproach: '',
      },
    ],
    ...rest,
  };
}

const keys = (grades: RevisionGradingResult[], options: Partial<Parameters<typeof dailySheet>[1]> = {}) =>
  dailySheet(grades, { now: NOW, ...options }).map((i) => `${i.subject}#${i.grade.tasks[0].taskId}`);

test('nothing graded, or nothing due: an empty sheet', () => {
  assert.deepEqual(keys([]), []);
  assert.deepEqual(keys([grade('1', 1, 2, 'optics')]), [], 'a weak skill rests 3 days');
});

test('a skill is due 3, 7 or 21 days after its newest task, by how it went', () => {
  const cases: [number, number, boolean][] = [
    [2, 2, false], // 33 %
    [2, 3, true],
    [3, 6, false], // 50 %
    [3, 7, true],
    [5, 20, false], // 83 %
    [5, 21, true],
  ];
  for (const [score, days, due] of cases) {
    assert.equal(keys([grade('1', score, days, 'optics')]).length, due ? 1 : 0, `${score}/6 after ${days} days`);
  }
  assert.equal(keys([grade('1', 4, 3, 'optics', { performance: 'weak' })]).length, 1, "the skill's own mark counts");
  // A newer task with the same skill starts the wait again.
  assert.deepEqual(keys([grade('1', 1, 9, 'optics'), grade('2', 4, 1, 'optics')]), []);
});

test('weakest skill first, within 15 points', () => {
  const grades = [
    grade('1', 3, 9, 'optics'),
    grade('2', 0, 9, 'magnetism'),
    grade('3', 2, 9, 'waves'),
    grade('4', 1, 9, 'energy'),
  ];
  assert.deepEqual(keys(grades), ['physics#2', 'physics#4']);
  assert.deepEqual(keys(grades, { budgetPoints: 18 }), ['physics#2', 'physics#4', 'physics#3']);
});

test('the first task always fits; a later one is skipped for a smaller one that fits', () => {
  assert.deepEqual(keys([grade('1', 5, 9, 'optics', { max: 20 })]), ['physics#1']);
  const grades = [grade('1', 0, 9, 'optics'), grade('2', 1, 9, 'waves', { max: 15 }), grade('3', 2, 9, 'energy')];
  assert.deepEqual(keys(grades), ['physics#1', 'physics#3']);
});

test('subjects alternate, and the same skill never comes twice in a row', () => {
  const grades = [
    grade('1', 0, 9, 'optics'),
    grade('2', 1, 9, 'waves'),
    grade('3', 2, 9, 'stoichiometry', { subject: 'chemistry' }),
  ];
  assert.deepEqual(keys(grades, { budgetPoints: 18 }), ['physics#1', 'chemistry#3', 'physics#2']);
  assert.deepEqual(keys([grade('1', 0, 9, 'optics'), grade('2', 1, 9, 'optics')]), ['physics#1']);
});

test('a task rests by its number of attempts, and a good one for 21 days', () => {
  const attempt = (days: number) => ({ createdAt: ago(days), totalScore: 1, maxScore: 6 });
  const third = (days: number) => grade('1', 1, days, 'optics', { attempts: [attempt(20), attempt(30)] });
  assert.deepEqual(keys([third(6)]), []);
  assert.deepEqual(keys([third(7)]), ['physics#1']);
  // The skill is due through task 2, but task 1 went well two weeks ago.
  const grades = [grade('1', 6, 14, 'optics'), grade('2', 1, 5, 'optics', { confidence: 'Low' })];
  assert.deepEqual(keys(grades), [], 'and a low-confidence grade is never on the sheet');
  assert.deepEqual(keys([grade('1', 6, 21, 'optics'), grades[1]]), ['physics#1']);
});

test('grades without a Valkolakki exam or without points are left out', () => {
  assert.deepEqual(keys([grade('1', 1, 9, 'optics', { examKey: undefined })]), []);
  assert.deepEqual(keys([grade('1', 1, 9, 'optics', { source: undefined })]), []);
  assert.deepEqual(keys([grade('1', 0, 9, 'optics', { max: 0 })]), []);
  assert.deepEqual(keys([{ ...grade('1', 1, 9, 'optics'), createdAt: 'x' }]), []);
});

test('a grade made today marks its task done and leaves the rest as it was', () => {
  const morning = [
    grade('1', 0, 9, 'optics'),
    grade('2', 1, 9, 'stoichiometry', { subject: 'chemistry' }),
    grade('3', 2, 9, 'energy'),
  ];
  const before = dailySheet(morning, { now: NOW });
  assert.deepEqual(
    before.map((i) => [i.grade.tasks[0].taskId, i.done]),
    [
      ['1', false],
      ['2', false],
    ]
  );
  // The server replaces the grade and keeps the old points as an attempt.
  const regraded = grade('1', 6, 0, 'optics', {
    attempts: [{ createdAt: morning[0].createdAt, totalScore: 0, maxScore: 6 }],
  });
  const newTask = grade('9', 0, 0, 'magnetism');
  const after = dailySheet([regraded, newTask, morning[1], morning[2]], { now: new Date(2026, 2, 30, 23, 59) });
  assert.deepEqual(
    after.map((i) => [i.grade.tasks[0].taskId, i.done, i.grade.totalScore]),
    [
      ['1', true, 6],
      ['2', false, 1],
    ]
  );
  assert.equal(after[0].skill, 'optics');
  // The next day task 1 has rested one day only, and its skill went well.
  assert.deepEqual(keys([regraded, newTask, morning[1], morning[2]], { now: new Date(2026, 2, 31, 8) }), [
    'chemistry#2',
    'physics#3',
  ]);
});

test('tasks chosen earlier today stay, even when the new grade has other skills or low confidence', () => {
  const morning = [grade('1', 0, 9, 'optics'), grade('2', 2, 9, 'waves'), grade('3', 3, 9, 'energy')];
  const chosen = dailySheet(morning, { now: NOW }).map((i) => i.key);
  assert.equal(chosen.length, 2);
  const regraded = grade('1', 5, 0, 'energy', {
    confidence: 'Low',
    attempts: [{ createdAt: morning[0].createdAt, totalScore: 0, maxScore: 6 }],
  });
  const later = [regraded, morning[1], morning[2]];
  assert.notDeepEqual(keys(later), ['physics#1', 'physics#2'], 'choosing again would change it');
  assert.deepEqual(keys(later, { keep: chosen }), ['physics#1', 'physics#2']);
  // A deleted task drops out; when all are gone, the sheet is chosen again.
  assert.deepEqual(keys([morning[1]], { keep: chosen }), ['physics#2']);
  assert.deepEqual(keys([morning[2]], { keep: chosen }), ['physics#3']);
});

test('time: 3 minutes per point, to the nearest 5', () => {
  assert.deepEqual([15, 6, 14, 1].map(sheetMinutes), [45, 20, 40, 5]);
});
