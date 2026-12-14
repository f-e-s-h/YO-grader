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
