import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RevisionGradingResult } from '@contract/types';
import { evidenceTitle, examPeriod, gradeContext, gradeName, shortDate, subjectName } from './names';
import { fi } from '../i18n/fi';
import { en } from '../i18n/en';

const fixture: RevisionGradingResult[] = JSON.parse(
  fs.readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), '../../shared/domain/__fixtures__/sample-revisions.json'),
    'utf8'
  )
);
const base = fixture[0];

function grade(overrides: Partial<RevisionGradingResult>, taskOverrides = {}): RevisionGradingResult {
  return { ...base, ...overrides, tasks: [{ ...base.tasks[0], ...taskOverrides }] };
}

test("a grade is named after its task's title, else its task number", () => {
  assert.equal(gradeName(grade({}, { taskTitle: 'Pascalin kolmio' }), fi), 'Pascalin kolmio');
  assert.equal(gradeName(grade({}, { taskTitle: '  ', taskId: '12' }), fi), fi.grade.task('12'));
  assert.equal(gradeName(grade({}, { taskTitle: undefined, taskId: '12' }), en), en.grade.task('12'));
});

test('long and short math are told apart by the exam key', () => {
  const long = grade({ subject: 'math', examKey: 'valkolakki:matematiikka-pitka/kevat-2025' });
  const short = grade({ subject: 'math', examKey: 'valkolakki:matematiikka-lyhyt/syksy-2024' });
  const unknown = grade({ subject: 'math', examKey: undefined });
  assert.equal(subjectName(long, fi), 'Pitkä matematiikka');
  assert.equal(subjectName(short, en), en.subjects.mathShort);
  assert.equal(subjectName(unknown, fi), 'Matematiikka');
  assert.equal(subjectName(grade({ subject: 'physics' }), fi), 'Fysiikka');
});

test('the exam period comes from the exam key, in the UI language', () => {
  assert.equal(examPeriod('valkolakki:fysiikka/syksy-2025', fi), 'syksy 2025');
  assert.equal(examPeriod('valkolakki:fysiikka/kevat-2025', fi), 'kevät 2025');
  assert.equal(examPeriod('valkolakki:fysiikka/kevat-2025', en), en.exam.spring('2025'));
  assert.equal(examPeriod('something-else', fi), undefined);
  assert.equal(examPeriod(undefined, fi), undefined);
});

test("a grade's context names the subject, the period and the task; without a period the exam's title", () => {
  const known = grade({ subject: 'physics', examKey: 'valkolakki:fysiikka/syksy-2025' }, { taskId: '8' });
  assert.equal(gradeContext(known, fi), 'Fysiikka, syksy 2025, tehtävä 8');
  const titled = grade(
    { subject: 'chemistry', examKey: undefined, examTitle: 'FI – Kemia, 26.3.2025' },
    { taskId: '4' }
  );
  assert.equal(gradeContext(titled, fi), 'FI – Kemia, 26.3.2025, tehtävä 4');
});

test('a short date drops the year only within the same year, and an invalid date is empty', () => {
  const now = new Date('2026-12-21T12:00:00');
  assert.equal(shortDate('2026-03-05T12:00:00', fi, now), '5.3.');
  assert.match(shortDate('2025-03-05T12:00:00', fi, now), /2025/);
  assert.equal(shortDate('not a date', fi, now), '');
});

test('T14: a Skills row is titled in the UI language, with the task name when there is one', () => {
  const g = {
    id: 'g1',
    examKey: 'valkolakki:fysiikka/syksy-2025',
    tasks: [{ taskId: '8', taskTitle: 'Pascalin kolmio' }],
  } as unknown as RevisionGradingResult;
  const item = {
    id: 'x',
    sourceTitle: '',
    score: 1,
    maxScore: 6,
    percentage: 17,
    date: '',
    revisionId: 'g1',
    taskId: '8',
  };
  assert.equal(evidenceTitle(item, 'physics', [g], fi), 'Pascalin kolmio (Fysiikka, syksy 2025, tehtävä 8)');
  assert.equal(evidenceTitle(item, 'physics', [g], en), 'Pascalin kolmio (Physics, autumn 2025, task 8)');
  g.tasks[0].taskTitle = undefined;
  assert.equal(evidenceTitle(item, 'physics', [g], fi), 'Fysiikka, syksy 2025, tehtävä 8');
});
