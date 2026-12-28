import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { callDeepSeek, deepSeekReplyText } from './deepseek';
import { ProviderHttpError, TruncatedOutputError } from '../grading/errors';
import type { ModelRequest } from '../grading/types';

const request: ModelRequest = { systemInstruction: 'sys', userPrompt: 'user', images: [] };
const realFetch = globalThis.fetch;
const realEnv = { ...process.env };

afterEach(() => {
  globalThis.fetch = realFetch;
  process.env = { ...realEnv };
});

/** Replaces fetch with one that answers every request with `body` and `init`, and records the calls. */
function stubFetch(body: unknown, init: ResponseInit = { status: 200 }) {
  const calls: { url: string; init?: RequestInit }[] = [];
  globalThis.fetch = (async (input: any, reqInit?: RequestInit) => {
    calls.push({ url: String(input?.url ?? input), init: reqInit });
    return new Response(JSON.stringify(body), {
      ...init,
      headers: { 'content-type': 'application/json', ...(init.headers as any) },
    });
  }) as typeof fetch;
  return calls;
}

test('L2: DeepSeek finish_reason "length" throws TruncatedOutputError', async () => {
  process.env.DEEPSEEK_API_KEY = 'test-key';
  stubFetch({ choices: [{ finish_reason: 'length', message: { content: '{"score": 4, "tas' } }] });
  await assert.rejects(callDeepSeek('deepseek-flash', request), (err: Error) => {
    assert.ok(err instanceof TruncatedOutputError);
    assert.equal(err.provider, 'DeepSeek');
    assert.equal(err.model, 'deepseek-flash');
    return true;
  });
});

test('DeepSeek returns the reply when it stopped normally, and passes the abort signal', async () => {
  process.env.DEEPSEEK_API_KEY = 'test-key';
  const calls = stubFetch({ choices: [{ finish_reason: 'stop', message: { content: '{"score": 4}' } }] });
  const signal = new AbortController().signal;
  assert.equal(await callDeepSeek('deepseek-flash', request, signal), '{"score": 4}');
  assert.equal(calls[0].init?.signal, signal);
  assert.equal(deepSeekReplyText('m', {}), '');
});

test('L7: a DeepSeek HTTP error carries its status and Retry-After', async () => {
  process.env.DEEPSEEK_API_KEY = 'test-key';
  stubFetch({ error: { message: 'Server overloaded' } }, { status: 503, headers: { 'retry-after': '4' } });
  await assert.rejects(callDeepSeek('deepseek-flash', request), (err: Error) => {
    assert.ok(err instanceof ProviderHttpError);
    assert.equal(err.status, 503);
    assert.equal(err.retryAfterMs, 4000);
    assert.match(err.message, /DeepSeek API error 503: Server overloaded/);
    assert.doesNotMatch(err.message, /test-key/);
    return true;
  });
});

test('T28: only a quick request turns the reasoning off; grading keeps it high', async () => {
  process.env.DEEPSEEK_API_KEY = 'test-key';
  const calls = stubFetch({ choices: [{ finish_reason: 'stop', message: { content: '{}' } }] });
  await callDeepSeek('deepseek-flash', request);
  await callDeepSeek('deepseek-flash', { ...request, quick: true });
  const [graded, quick] = calls.map((c) => JSON.parse(String(c.init?.body)));
  assert.deepEqual([graded.reasoning_effort, graded.thinking], ['high', undefined]);
  assert.deepEqual([quick.reasoning_effort, quick.thinking], [undefined, { type: 'disabled' }]);
});

test('L14: a connection that drops during the reply is an error, not an empty reply; a non-JSON reply stays empty', async () => {
  process.env.DEEPSEEK_API_KEY = 'test-key';
  const reply = (start: (c: ReadableStreamDefaultController) => void) => {
    globalThis.fetch = (async () => new Response(new ReadableStream({ start }))) as typeof fetch;
  };
  reply((c) => {
    c.enqueue(new TextEncoder().encode('{"choices": ['));
    c.error(new TypeError('terminated'));
  });
  await assert.rejects(callDeepSeek('deepseek-flash', request), /^TypeError: terminated$/);
  reply((c) => {
    c.enqueue(new TextEncoder().encode('<html>'));
    c.close();
  });
  assert.equal(await callDeepSeek('deepseek-flash', request), '');
});
