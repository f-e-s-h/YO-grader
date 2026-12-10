/** groupByExam and formatPoints (S6). */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { RevisionGradingResult } from '@contract/types';
import samples from './__fixtures__/sample-revisions.json' with { type: 'json' };
import { formatPoints, gradeTitle, groupByExam, valkolakkiExamUrl } from './grades';

const sample = samples[0] as unknown as RevisionGradingResult;

function grade(
  id: string,
  taskId: string,
  createdAt: string,
  exam?: { key: string; title: string },
  score = 3
): RevisionGradingResult {
  return {
    ...sample,
    id,
    createdAt,
    subject: 'physics',
    examKey: exam?.key,
    examTitle: exam?.title,
    totalScore: score,
    maxScore: 12,
    tasks: [{ ...sample.tasks[0], taskId, score, maxScore: 12 }],
  };
}

test('formatPoints uses a Finnish decimal comma', () => {
  assert.equal(formatPoints(4), '4');
  assert.equal(formatPoints(0), '0');
  assert.equal(formatPoints(1.5), '1,5');
  assert.equal(formatPoints(12.25), '12,3');
  assert.equal(formatPoints(-0.5), '-0,5');
});

test('groupByExam: newest exam first, tasks in exam order, other grades last', () => {
  const spring = { key: 'valkolakki:fysiikka/kevat-2025', title: 'FI – Fysiikka, 26.3.2025' };
  const autumn = { key: 'valkolakki:fysiikka/syksy-2024', title: 'FI – Fysiikka, 20.9.2024' };
  const groups = groupByExam([
    grade('a', '2.10', '2026-09-01T00:00:00.000Z', spring, 4),
    grade('b', '2.2', '2026-09-02T00:00:00.000Z', spring, 5.5),
    grade('c', '1', '2026-09-05T00:00:00.000Z', autumn),
    grade('d', '7', '2026-10-01T00:00:00.000Z'),
    sample,
  ]);

  assert.deepEqual(
    groups.map((g) => g.key),
    [autumn.key, spring.key, '__other__']
  );
  const [first, second, other] = groups;
  assert.equal(first.title, autumn.title);
  assert.equal(first.url, 'https://valkolakki.com/yo-kokeet/fysiikka/syksy-2024');
  assert.equal(first.subject, 'physics');

  assert.deepEqual(
    second.grades.map((g) => g.tasks[0].taskId),
    ['2.2', '2.10']
  );
  assert.equal(second.totalScore, 9.5);
  assert.equal(second.maxScore, 24);
  assert.equal(second.latest, Date.parse('2026-09-02T00:00:00.000Z'));

  assert.equal(other.title, 'Other grades');
  assert.equal(other.subject, undefined);
  assert.equal(other.url, undefined);
  assert.deepEqual(
    other.grades.map((g) => g.tasks[0].taskId),
    ['7', '12']
  );
  assert.deepEqual(groupByExam([]), []);
});

test('grade titles and exam URLs', () => {
  assert.equal(gradeTitle(sample), 'Task 12');
  assert.equal(gradeTitle({ ...sample, tasks: [], taskLabel: 'Upload' }), 'Upload');
  assert.equal(valkolakkiExamUrl('valkolakki:kemia/kevat-2025'), 'https://valkolakki.com/yo-kokeet/kemia/kevat-2025');
  assert.equal(valkolakkiExamUrl('kemia/kevat-2025'), undefined);
  assert.equal(valkolakkiExamUrl(undefined), undefined);
});
