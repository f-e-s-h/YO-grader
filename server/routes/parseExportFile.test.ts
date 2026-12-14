import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseExportFile } from './parseExportFile';

const grade = (id: string, extra: object = {}) => ({
  id,
  createdAt: '2026-01-01T00:00:00.000Z',
  totalScore: 3,
  maxScore: 6,
  confidence: 'High',
  tasks: [
    { taskId: '1', score: 3, maxScore: 6, status: 'completed', skills: [], whatIsCorrect: '', correctApproach: '' },
  ],
  ...extra,
});
const file = (revisions: unknown[]) => ({ version: 1, exportedAt: '2026-01-02T00:00:00.000Z', revisions });

test('T9: a valid export file gives its grades', () => {
  const revisions = parseExportFile(file([grade('a'), grade('b', { attempts: [] })]));
  assert.ok(Array.isArray(revisions));
  assert.deepEqual(
    revisions.map((r) => r.id),
    ['a', 'b']
  );
  assert.deepEqual(parseExportFile(file([])), []);
});

test('T9: a 0.2.0 grade with submission, grader, attempts and criteria is valid', () => {
  const full = grade('full', {
    examKey: 'valkolakki:matematiikka-lyhyt/kevat-2025',
    examTitle: 'FI – Matematiikka',
    hvpVersion: 'Lopulliset',
    confidenceNotes: 'ok',
    rawReport: '{}',
    submission: {
      answerText: 'x = 9',
      questionText: 'Ratkaise',
      hvpText: 'x = 9',
      hvpVersion: 'Lopulliset',
      imageCount: 0,
    },
    grader: { provider: 'DeepSeek', model: 'deepseek-v4-pro', durationMs: 15000 },
    attempts: [{ createdAt: '2025-12-01T00:00:00.000Z', totalScore: 1, maxScore: 6 }],
    tasks: [
      {
        taskId: '2',
        taskTitle: 'Yhtälö',
        score: 3,
        maxScore: 6,
        status: 'completed',
        skills: [],
        criteriaChecklist: [{ criterion: 'c', pointsAllocated: 3, pointsEarned: 3, status: 'passed', feedback: 'f' }],
        whatIsCorrect: 'w',
        pointsLostExplanation: 'p',
        errorClassification: 'other',
        correctApproach: 'c',
      },
    ],
  });
  const revisions = parseExportFile(file([full]));
  assert.ok(Array.isArray(revisions), String(revisions));
});

test('T9: the wrong shape or version is rejected', () => {
  assert.match(parseExportFile(null) as string, /export file/);
  assert.match(parseExportFile([grade('a')]) as string, /export file/);
  assert.match(parseExportFile({ ...file([]), version: 2 }) as string, /Unsupported backup version 2/);
  assert.match(parseExportFile({ version: 1 }) as string, /no revisions list/);
});

test('T9: one bad grade rejects the whole file, naming it', () => {
  const bad: [object, RegExp][] = [
    [grade(''), /has no id/],
    [grade('a', { createdAt: 'yesterday' }), /createdAt/],
    [grade('a', { totalScore: '3' }), /totalScore/],
    [grade('a', { confidence: 'Sure' }), /confidence/],
    [grade('a', { subject: 'biology' }), /unknown subject/],
    [grade('a', { tasks: 'none' }), /tasks list/],
    [grade('a', { tasks: [{ score: 1, maxScore: 2 }] }), /taskId/],
    [grade('a', { attempts: [{ createdAt: 'x' }] }), /attempts/],
    // Fields the app shows as text: a wrong type would crash the page that shows the grade.
    [grade('a', { submission: { imageCount: 0 } }), /submission/],
    [grade('a', { submission: 'my answer' }), /submission/],
    [grade('a', { grader: { provider: 1, model: 'm', durationMs: 1 } }), /grader/],
    [grade('a', { examKey: 5 }), /examKey/],
    [grade('a', { confidenceNotes: { text: 'x' } }), /confidenceNotes/],
    [grade('a', { tasks: [{ ...grade('t').tasks[0], whatIsCorrect: 5 }] }), /whatIsCorrect/],
    [grade('a', { tasks: [{ ...grade('t').tasks[0], criteriaChecklist: 'all ok' }] }), /criteria/],
    [grade('a', { tasks: [{ ...grade('t').tasks[0], criteriaChecklist: [{ criterion: 1 }] }] }), /criteria/],
  ];
  for (const [revision, message] of bad) {
    const result = parseExportFile(file([grade('ok'), revision]));
    assert.equal(typeof result, 'string');
    assert.match(result as string, message);
    assert.match(result as string, /^Grade 2.*Nothing was imported\.$/);
  }
});

test('T9: duplicate ids in one file are rejected', () => {
  assert.match(parseExportFile(file([grade('a'), grade('a')])) as string, /Grade 2 \(a\) has the same id/);
});
