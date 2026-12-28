import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { RevisionGradingResult } from '@contract/types';
import { DAILY_SHEET_STORAGE_KEY, rememberSheet, todaysSheet } from './dailySheet';

const NOW = new Date(2026, 2, 10, 9);
const TOMORROW = new Date(2026, 2, 11, 9);

function memoryStorage(data: Record<string, string> = {}) {
  return { data, getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v) };
}

const grade = (taskId: string, score: number, skill: string): RevisionGradingResult => ({
  id: taskId,
  createdAt: new Date(2026, 2, 1, 12).toISOString(),
  subject: 'physics',
  totalScore: score,
  maxScore: 10,
  confidence: 'High',
  source: 'valkolakki',
  examKey: 'valkolakki:fysiikka/syksy-2025',
  tasks: [
    {
      taskId,
      score,
      maxScore: 10,
      status: 'completed',
      skills: [{ skill, performance: undefined as never }],
      whatIsCorrect: '',
      correctApproach: '',
    },
  ],
});
const ids = (items: ReturnType<typeof todaysSheet>) => items.map((i) => i.taskId);

test('T27: the day keeps its tasks when grades change, and the next day gets new ones', () => {
  const storage = memoryStorage();
  const grades = [grade('1', 2, 'optics'), grade('2', 4, 'waves')];
  const sheet = todaysSheet(grades, [], NOW, storage);
  assert.deepEqual(ids(sheet), ['1']);
  rememberSheet(sheet, NOW, storage);
  // A backup brings in a weaker task.
  const more = [...grades, grade('3', 0, 'energy')];
  assert.deepEqual(ids(todaysSheet(more, [], NOW, storage)), ['1']);
  assert.deepEqual(ids(todaysSheet(more, [], TOMORROW, storage)), ['3']);
});

test('T27: an empty sheet is not saved; broken or blocked storage only means choosing again', () => {
  const storage = memoryStorage();
  rememberSheet([], NOW, storage);
  assert.deepEqual(storage.data, {});
  for (const text of ['{', 'null', '[]', '{"day":1}', `{"day":${new Date(2026, 2, 10).getTime()},"keys":[1,null]}`]) {
    assert.deepEqual(
      ids(todaysSheet([grade('1', 2, 'optics')], [], NOW, memoryStorage({ [DAILY_SHEET_STORAGE_KEY]: text }))),
      ['1']
    );
  }
  const fail = () => {
    throw new Error('SecurityError');
  };
  const blocked = { getItem: fail, setItem: fail };
  const sheet = todaysSheet([grade('1', 2, 'optics')], [], NOW, blocked);
  assert.deepEqual(ids(sheet), ['1']);
  rememberSheet(sheet, NOW, blocked);
});

test('T28: a new task from the index stays on the sheet for the day', () => {
  const storage = memoryStorage();
  const task = { examKey: 'valkolakki:fysiikka/kevat-2025', subject: 'physics' as const, maxScore: 10, seenAt: '' };
  const sheet = todaysSheet([grade('1', 2, 'optics')], [{ ...task, taskId: '5', skills: ['optics'] }], NOW, storage);
  assert.deepEqual(ids(sheet), ['5']);
  rememberSheet(sheet, NOW, storage);
  const index = ['4', '5'].map((taskId) => ({ ...task, taskId, skills: ['optics'] }));
  assert.deepEqual(ids(todaysSheet([grade('1', 2, 'optics')], index, NOW, storage)), ['5']);
});
