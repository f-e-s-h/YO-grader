import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { RevisionGradingResult } from '@contract/types';
import { mergeRevisions } from './merge';

function grade(
  id: string,
  createdAt: string,
  extra: Partial<RevisionGradingResult> = {},
  taskId = '4'
): RevisionGradingResult {
  return {
    id,
    createdAt,
    subject: 'math',
    source: 'valkolakki',
    examKey: 'valkolakki:math/2025',
    totalScore: 3,
    maxScore: 6,
    confidence: 'High',
    tasks: [{ taskId, score: 3, maxScore: 6, status: 'completed', skills: [], whatIsCorrect: '', correctApproach: '' }],
    ...extra,
  };
}
const ids = (rs: RevisionGradingResult[]) => rs.map((r) => r.id);

test('union: grades of other tasks from the other computer are added, local ones kept, newest first', () => {
  const local = [grade('a', '2026-01-02T00:00:00Z', {}, '1')];
  const remote = [grade('b', '2026-01-03T00:00:00Z', {}, '2')];
  const result = mergeRevisions(local, remote, []);
  assert.deepEqual(ids(result.revisions), ['b', 'a']);
  assert.deepEqual(result.counts, { added: 1, updated: 0, removed: 0 });
  assert.equal(result.changed, true);
});

test('same id: the newer createdAt wins; on a tie the local copy stays', () => {
  const local = [grade('a', '2026-01-01T00:00:00Z', { totalScore: 1 })];
  assert.equal(
    mergeRevisions(local, [grade('a', '2026-01-05T00:00:00Z', { totalScore: 5 })], []).revisions[0].totalScore,
    5
  );
  const tie = mergeRevisions(local, [grade('a', '2026-01-01T00:00:00Z', { totalScore: 9 })], []);
  assert.equal(tie.revisions[0].totalScore, 1);
  assert.equal(tie.changed, false);
});

test('a regrade of the same task on the other computer replaces the local grade and keeps it as an attempt', () => {
  const local = [grade('old', '2026-01-01T00:00:00Z', { totalScore: 2 })];
  const remote = [grade('new', '2026-01-02T00:00:00Z', { totalScore: 5 })];
  const result = mergeRevisions(local, remote, []);
  assert.deepEqual(ids(result.revisions), ['new']);
  assert.deepEqual(result.revisions[0].attempts, [{ createdAt: '2026-01-01T00:00:00Z', totalScore: 2, maxScore: 6 }]);
  assert.deepEqual(result.counts, { added: 1, updated: 0, removed: 1 });
});

test('the other computer still holding the replaced grade changes nothing here', () => {
  const folded = grade('new', '2026-01-02T00:00:00Z', {
    attempts: [{ createdAt: '2026-01-01T00:00:00Z', totalScore: 3, maxScore: 6 }],
  });
  const result = mergeRevisions([folded], [grade('old', '2026-01-01T00:00:00Z')], []);
  assert.equal(result.changed, false);
  assert.deepEqual(result.revisions, [folded]);
});

test('a deleted grade is removed, and does not come back from a computer that still has it', () => {
  const local = [grade('a', '2026-01-01T00:00:00Z', {}, '1'), grade('b', '2026-01-02T00:00:00Z', {}, '2')];
  const deletions = [{ id: 'a', deletedAt: '2026-01-03T00:00:00Z' }];
  const result = mergeRevisions(local, [grade('a', '2026-01-01T00:00:00Z', {}, '1')], deletions);
  assert.deepEqual(ids(result.revisions), ['b']);
  assert.deepEqual(result.counts, { added: 0, updated: 0, removed: 1 });
});

test('deleting a regrade also drops the older grade of that task the other computer still has; a newer one stays', () => {
  const deletion = {
    id: 'new',
    deletedAt: '2026-01-05T00:00:00Z',
    createdAt: '2026-01-02T00:00:00Z',
    examKey: 'valkolakki:math/2025',
    taskId: '4',
  };
  assert.deepEqual(mergeRevisions([], [grade('old', '2026-01-01T00:00:00Z')], [deletion]).revisions, []);
  assert.deepEqual(ids(mergeRevisions([], [grade('later', '2026-01-06T00:00:00Z')], [deletion]).revisions), ['later']);
});

test('merging twice changes nothing the second time', () => {
  const local = [grade('a', '2026-01-01T00:00:00Z', {}, '1'), grade('old', '2026-01-01T00:00:00Z')];
  const remote = [grade('b', '2026-01-02T00:00:00Z', {}, '2'), grade('new', '2026-01-03T00:00:00Z')];
  const once = mergeRevisions(local, remote, []);
  const twice = mergeRevisions(once.revisions, remote, []);
  assert.equal(twice.changed, false);
  assert.deepEqual(twice.revisions, once.revisions);
});

test('grades that are not one Valkolakki task are never folded together', () => {
  const upload = (id: string) => grade(id, '2026-01-01T00:00:00Z', { source: 'upload', examKey: undefined });
  assert.deepEqual(ids(mergeRevisions([upload('u1')], [upload('u2')], []).revisions).sort(), ['u1', 'u2']);
});
