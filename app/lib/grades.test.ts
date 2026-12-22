import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RevisionGradingResult } from '@contract/types';
import { EMPTY_FILTER, filterGrades, gradeDisplayTitle, gradesInSubject, isFilterActive } from './grades';
import { fi } from '../i18n/fi';
import { en } from '../i18n/en';

const fixture: RevisionGradingResult[] = JSON.parse(
  fs.readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), '../../shared/domain/__fixtures__/sample-revisions.json'),
    'utf8'
  )
);
const base = fixture[0];

function grade(id: string, overrides: Partial<RevisionGradingResult>, taskOverrides = {}): RevisionGradingResult {
  return { ...base, id, ...overrides, tasks: [{ ...base.tasks[0], ...taskOverrides }] };
}

const grades = [
  base, // math, High, "Pascalin kolmio", induction proof
  grade(
    'phys',
    { subject: 'physics', confidence: 'Low', examTitle: 'FI – Fysiikka, 17.3.2025' },
    {
      taskId: '3',
      taskTitle: 'Heittoliike',
      whatIsCorrect: 'Alkunopeus jaettu komponentteihin.',
      pointsLostExplanation: 'Yksiköt puuttuvat.',
      correctApproach: '',
      criteriaChecklist: [],
    }
  ),
  grade(
    'chem',
    { subject: 'chemistry', confidence: 'Medium', examTitle: 'FI – Kemia, 26.3.2025' },
    {
      taskId: '2',
      taskTitle: 'Titraus',
      whatIsCorrect: 'Reaktioyhtälö oikein.',
      pointsLostExplanation: 'Ainemäärä laskettu väärin.',
      correctApproach: '',
      criteriaChecklist: [],
    }
  ),
  grade('nosubject', { subject: undefined, confidence: 'Low', examTitle: undefined }, { taskId: '5' }),
];

const ids = (list: RevisionGradingResult[]) => list.map((g) => g.id);
const titleFi = (g: RevisionGradingResult) => gradeDisplayTitle(g, fi);

test('gradesInSubject: one subject or all; a grade without a subject is math (U7)', () => {
  assert.deepEqual(ids(gradesInSubject(grades, 'all')), ids(grades));
  assert.deepEqual(ids(gradesInSubject(grades, 'math')), [base.id, 'nosubject']);
  assert.deepEqual(ids(gradesInSubject(grades, 'physics')), ['phys']);
  assert.deepEqual(gradesInSubject([base], 'chemistry'), []);
});

test('gradeDisplayTitle follows the UI language', () => {
  assert.equal(gradeDisplayTitle(base, fi), 'Tehtävä 12');
  assert.equal(gradeDisplayTitle(base, en), 'Task 12');
  const multi = { ...base, tasks: [base.tasks[0], base.tasks[0]], taskLabel: undefined };
  assert.equal(gradeDisplayTitle(multi, fi), 'Arvioitu vastaus');
});

test('filterGrades: no filter keeps everything', () => {
  assert.deepEqual(ids(filterGrades(grades, EMPTY_FILTER, titleFi)), ids(grades));
  assert.equal(isFilterActive(EMPTY_FILTER), false);
  assert.equal(isFilterActive({ ...EMPTY_FILTER, query: '   ' }), false);
});

test('filterGrades: by subject (a grade without a subject is math)', () => {
  const math = filterGrades(grades, { ...EMPTY_FILTER, subject: 'math' }, titleFi);
  assert.deepEqual(ids(math), [base.id, 'nosubject']);
  assert.deepEqual(ids(filterGrades(grades, { ...EMPTY_FILTER, subject: 'physics' }, titleFi)), ['phys']);
});

test('filterGrades: low confidence only, combined with a subject', () => {
  assert.deepEqual(ids(filterGrades(grades, { ...EMPTY_FILTER, lowConfidenceOnly: true }, titleFi)), [
    'phys',
    'nosubject',
  ]);
  assert.deepEqual(ids(filterGrades(grades, { subject: 'physics', lowConfidenceOnly: true, query: '' }, titleFi)), [
    'phys',
  ]);
});

test('filterGrades: search looks at the title, the exam and the feedback, case-insensitively', () => {
  const search = (query: string) => ids(filterGrades(grades, { ...EMPTY_FILTER, query }, titleFi));
  assert.deepEqual(search('tehtävä 3'), ['phys'], 'displayed title');
  assert.deepEqual(search('KEMIA'), ['chem'], 'exam title');
  assert.deepEqual(search('yksiköt'), ['phys'], 'points lost');
  assert.deepEqual(search('heittoliike'), ['phys'], 'task title');
  assert.deepEqual(search('induktio'), [base.id, 'nosubject'], 'model feedback');
  assert.deepEqual(search('  Yksiköt   PUUTTUVAT '), ['phys'], 'whitespace and case are ignored');
  assert.deepEqual(search('kemia yksiköt'), [], 'a phrase, not separate words');
});
