import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchTaskIndex } from './taskIndex';

const answer = (body: string) => (async () => new Response(body)) as unknown as typeof fetch;

test('T28: the task index, or nothing when it cannot be read', async () => {
  const entry = { examKey: 'valkolakki:kemia/kevat-2025', subject: 'chemistry', taskId: '1', skills: [], seenAt: '' };
  assert.deepEqual(await fetchTaskIndex(answer(JSON.stringify({ success: true, entries: [entry] }))), [entry]);
  for (const body of ['<html>', 'null', '{"success":false,"error":"x"}', '{"success":true}']) {
    assert.deepEqual(await fetchTaskIndex(answer(body)), [], body);
  }
  const down = (async () => Promise.reject(new TypeError('fetch failed'))) as unknown as typeof fetch;
  assert.deepEqual(await fetchTaskIndex(down), []);
});
