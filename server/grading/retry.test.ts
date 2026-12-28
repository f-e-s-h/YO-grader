import { test } from 'node:test';
import assert from 'node:assert/strict';
import { callWithRetry, parseRetryAfter } from './retry';
import { ProviderHttpError, TruncatedOutputError } from './errors';

const noSleep = async () => {};

function failingThen<T>(errors: unknown[], value: T) {
  let calls = 0;
  const op = async () => {
    calls++;
    if (calls <= errors.length) throw errors[calls - 1];
    return value;
  };
  return { op, calls: () => calls };
}

test('L7: retries 429, 500, 502, 503 and 504 by status', async () => {
  for (const status of [429, 500, 502, 503, 504]) {
    const { op, calls } = failingThen([new ProviderHttpError('DeepSeek', status, `error ${status}`)], 'ok');
    assert.equal(await callWithRetry(op, 3, 1, 'test', { sleep: noSleep }), 'ok');
    assert.equal(calls(), 2, `status ${status}`);
  }
});

test('L7: a message that merely contains "503" or "429" is not retried', async () => {
  const err = Object.assign(new Error('Invalid image: 1503 bytes, 429 px'), { status: 400 });
  const { op, calls } = failingThen([err], 'ok');
  await assert.rejects(callWithRetry(op, 3, 1, 'test', { sleep: noSleep }), /1503 bytes/);
  assert.equal(calls(), 1);

  const noStatus = failingThen([new Error('UNAVAILABLE 503 high demand')], 'ok');
  await assert.rejects(callWithRetry(noStatus.op, 3, 1, 'test', { sleep: noSleep }));
  assert.equal(noStatus.calls(), 1);
});

test('L7: auth errors and truncated output are not retried', async () => {
  for (const err of [new ProviderHttpError('DeepSeek', 401, 'bad key'), new TruncatedOutputError('DeepSeek', 'm')]) {
    const { op, calls } = failingThen([err], 'ok');
    await assert.rejects(callWithRetry(op, 3, 1, 'test', { sleep: noSleep }));
    assert.equal(calls(), 1);
  }
});

test('L7: stops after maxRetries tries', async () => {
  const errors = Array.from({ length: 5 }, () => new ProviderHttpError('DeepSeek', 503, 'busy'));
  const { op, calls } = failingThen(errors, 'ok');
  await assert.rejects(callWithRetry(op, 3, 1, 'test', { sleep: noSleep }), /busy/);
  assert.equal(calls(), 3);
});

test('L7: waits for Retry-After instead of the backoff', async () => {
  const waits: number[] = [];
  const { op } = failingThen([new ProviderHttpError('DeepSeek', 429, 'slow down', 7000)], 'ok');
  await callWithRetry(op, 3, 1, 'test', { sleep: async (ms) => void waits.push(ms) });
  assert.deepEqual(waits, [7000]);
});

test('L7: a Retry-After past the deadline is not waited for', async () => {
  const waits: number[] = [];
  const { op, calls } = failingThen([new ProviderHttpError('DeepSeek', 429, 'slow down', 60_000)], 'ok');
  await assert.rejects(
    callWithRetry(op, 3, 1, 'test', { deadline: Date.now() + 5000, sleep: async (ms) => void waits.push(ms) }),
    /slow down/
  );
  assert.equal(calls(), 1);
  assert.deepEqual(waits, []);
});

test('parseRetryAfter reads seconds and HTTP dates', () => {
  assert.equal(parseRetryAfter('3'), 3000);
  assert.equal(parseRetryAfter(' 1.5 '), 1500);
  const now = Date.parse('2026-01-01T00:00:00Z');
  assert.equal(parseRetryAfter('Thu, 01 Jan 2026 00:00:10 GMT', now), 10_000);
  assert.equal(parseRetryAfter('Wed, 31 Dec 2025 00:00:00 GMT', now), 0);
  assert.equal(parseRetryAfter(null), undefined);
  assert.equal(parseRetryAfter('soon'), undefined);
});

test('L14: a dropped connection is tried once more after a second, then thrown', async () => {
  const dropped = () => new TypeError('fetch failed', { cause: Object.assign(new Error('x'), { code: 'ECONNRESET' }) });
  const waits: number[] = [];
  const sleep = async (ms: number) => void waits.push(ms);
  for (const error of [dropped(), new TypeError('terminated'), new TypeError('fetch failed')]) {
    const once = failingThen([error], 'ok');
    assert.equal(await callWithRetry(once.op, 2, 2500, 'test', { sleep }), 'ok');
  }
  assert.deepEqual(waits, [1000, 1000, 1000]);
  const twice = failingThen([dropped(), dropped()], 'ok');
  await assert.rejects(callWithRetry(twice.op, 4, 1, 'test', { sleep }), /fetch failed/);
  assert.equal(twice.calls(), 2);
  // A bug or the deadline is not a dropped connection.
  for (const error of [new TypeError('x is not a function'), new DOMException('timeout', 'TimeoutError')]) {
    const other = failingThen([error], 'ok');
    await assert.rejects(callWithRetry(other.op, 4, 1, 'test', { sleep }));
    assert.equal(other.calls(), 1);
  }
});
