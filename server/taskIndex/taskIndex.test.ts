/** T28: labelling an exam's tasks and the file they are kept in. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { TaskIndexEntry } from '@contract/types';
import type { ModelRequest } from '../grading/types';
import { labelTasks } from './labelTasks';
import { createTaskIndexStore } from './store';

const tempFile = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'yo-grader-index-')), 'data', 'task-index.json');

const entry = (taskId: string, skills = ['optics']): TaskIndexEntry => ({
  examKey: 'valkolakki:fysiikka/kevat-2025',
  subject: 'physics',
  taskId,
  skills,
  seenAt: '2027-01-02T10:00:00.000Z',
});

test('labels: one known skill per task; "none" and unknown names are none; a task left out stays missing', async () => {
  const requests: ModelRequest[] = [];
  const tasks = ['1', '2.1', '2.2', '3', '4'].map((taskId) => ({ taskId, text: `Text of ${taskId}` }));
  const labels = await labelTasks('physics', tasks, async (request) => {
    requests.push(request);
    return '```json\n{"1": "optics", "2.1": "none", "2.2": "calculus", "3": ["waves"], "9": "waves"}\n```';
  });
  assert.deepEqual(
    [...labels],
    [
      ['1', ['optics']],
      ['2.1', []],
      ['2.2', []],
      ['3', []],
    ]
  );
  assert.equal(requests.length, 1);
  assert.match(requests[0].systemInstruction, /"thermodynamics"/);
  assert.match(requests[0].userPrompt, /=== TASK 2\.1 ===\nText of 2\.1/);
});

test('labels: a failed request or a reply that is not an object throws', async () => {
  const tasks = [{ taskId: '1', text: 'x' }];
  await assert.rejects(labelTasks('math', tasks, async () => '["algebra"]'));
  await assert.rejects(labelTasks('math', tasks, async () => ''));
  await assert.rejects(
    labelTasks('math', tasks, () => Promise.reject(new Error('no'))),
    /^Error: no$/
  );
});

test('store: adds only new tasks, also when two exams are saved at once, and leaves no temp file', async () => {
  const file = tempFile();
  const store = createTaskIndexStore(file);
  assert.deepEqual(await store.getEntries(), []);
  await Promise.all([
    store.addEntries([entry('1'), entry('1', ['waves'])]),
    store.addEntries([entry('1', []), entry('2')]),
  ]);
  assert.deepEqual(await store.getEntries(), [entry('1'), entry('2')]);
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ['task-index.json']);
});

test('store: an unreadable file starts over instead of blocking', async () => {
  const file = tempFile();
  const store = createTaskIndexStore(file);
  await store.addEntries([entry('1')]);
  for (const content of ['{"broken', '{}', '']) {
    fs.writeFileSync(file, content);
    assert.deepEqual(await store.getEntries(), [], content);
  }
  fs.writeFileSync(file, JSON.stringify([null, { taskId: '1' }, entry('3')]));
  assert.deepEqual(await store.getEntries(), [entry('3')]);
});
