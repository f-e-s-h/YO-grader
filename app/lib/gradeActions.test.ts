import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import type { RevisionGradingResult } from '@contract/types';
import samples from '@domain/__fixtures__/sample-revisions.json' with { type: 'json' };
import { canRegrade, parsePoints, regrade, saveCorrection } from './gradeActions';

const sample = samples[0] as unknown as RevisionGradingResult;
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

/** Answers the calls in order; the last answer repeats. */
function stub(...replies: [number, unknown][]) {
  const calls: string[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const [status, body] = replies[Math.min(calls.length, replies.length - 1)];
    calls.push(`${init?.method ?? 'GET'} ${url} ${init?.body ?? ''}`.trim());
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  return calls;
}

test('T13: points with a comma or a dot, from 0 to the maximum', () => {
  assert.equal(parsePoints(' 4,5 ', 6), 4.5);
  assert.equal(parsePoints('4.5', 6), 4.5);
  assert.equal(parsePoints('0', 6), 0);
  assert.equal(parsePoints('6', 6), 6);
  for (const bad of ['', 'x', '-1', '7', '6,1', '4,25', '4,', '1e1', '4 5'])
    assert.equal(parsePoints(bad, 6), null, bad);
});

test('T17: only an answer that was saved whole can be graded again', () => {
  const submission = { answerText: 'x', questionText: '', hvpText: '', imageCount: 0 };
  assert.equal(canRegrade({ ...sample, submission }), true);
  assert.equal(canRegrade({ ...sample, submission: { ...submission, imageCount: 1 } }), false);
  assert.equal(canRegrade({ ...sample, submission: undefined }), false);
});

test('T13: saving sends the score, going back to the model sends DELETE, and an error is passed on', async () => {
  const calls = stub([200, { success: true, revision: sample }]);
  assert.deepEqual(await saveCorrection('a/b', { totalScore: 4 }), { ok: true, grade: sample });
  await saveCorrection('a/b', null);
  assert.deepEqual(calls, [
    'PUT /api/revisions/a%2Fb/correction {"totalScore":4}',
    'DELETE /api/revisions/a%2Fb/correction',
  ]);
  stub([500, { success: false, error: 'Disk full' }]);
  assert.deepEqual(await saveCorrection('a', null), { ok: false, error: 'Disk full' });
});

test('T17: regrade polls until the new grade is there; a refusal, a failure or no answer is an error', async () => {
  const wait = async () => {};
  const calls = stub(
    [202, { success: true, jobId: 'j1' }],
    [200, { success: true, status: 'processing' }],
    [200, { success: true, status: 'completed', revision: sample }]
  );
  assert.deepEqual(await regrade('a', { wait }), { ok: true, grade: sample });
  assert.equal(calls.length, 3);
  stub([400, { success: false, error: 'screenshots' }]);
  assert.deepEqual(await regrade('a', { wait }), { ok: false, error: 'screenshots' });
  stub([202, { success: true, jobId: 'j1' }], [200, { success: false, status: 'failed', error: 'No balance' }]);
  assert.deepEqual(await regrade('a', { wait }), { ok: false, error: 'No balance' });
  stub([202, { success: true, jobId: 'j1' }], [404, { success: false, error: 'expired' }]);
  assert.deepEqual(await regrade('a', { wait }), { ok: false, error: 'expired' });
  let time = 0;
  stub([202, { success: true, jobId: 'j1' }], [200, { success: true, status: 'processing' }]);
  const slow = await regrade('a', { wait, now: () => (time += 60_000) });
  assert.deepEqual(slow, { ok: false, error: 'Timeout' });
  globalThis.fetch = (async () => {
    throw new TypeError('Failed to fetch');
  }) as typeof fetch;
  assert.deepEqual(await regrade('a', { wait }), { ok: false, error: 'Failed to fetch' });
});
