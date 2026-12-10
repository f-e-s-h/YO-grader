import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { callDeepSeek, deepSeekReplyText } from './deepseek';
import { callGemini, geminiReplyText, geminiRetryAfterMs } from './gemini';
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

test('L2: Gemini finishReason MAX_TOKENS throws TruncatedOutputError', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  stubFetch({
    candidates: [{ finishReason: 'MAX_TOKENS', content: { role: 'model', parts: [{ text: '{"score": 4, "ta' }] } }],
  });
  await assert.rejects(callGemini('gemini-3.7-flash', request), (err: Error) => {
    assert.ok(err instanceof TruncatedOutputError);
    assert.equal(err.provider, 'Gemini');
    return true;
  });
});

test('Gemini returns the reply when it stopped normally', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  stubFetch({ candidates: [{ finishReason: 'STOP', content: { role: 'model', parts: [{ text: '{"score": 4}' }] } }] });
  assert.equal(await callGemini('gemini-3.7-flash', request), '{"score": 4}');
  assert.equal(geminiReplyText('m', { candidates: [{ finishReason: 'STOP' }] }), '');
});

test('L7: a Gemini HTTP error keeps its status and the RetryInfo delay', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  stubFetch(
    {
      error: {
        code: 429,
        message: 'Quota exceeded',
        status: 'RESOURCE_EXHAUSTED',
        details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '12s' }],
      },
    },
    { status: 429 }
  );
  await assert.rejects(callGemini('gemini-3.7-flash', request), (err: any) => {
    assert.equal(err.status, 429);
    assert.equal(err.retryAfterMs, 12_000);
    return true;
  });
});

test('geminiRetryAfterMs prefers the Retry-After header', () => {
  assert.equal(geminiRetryAfterMs('3', '{}'), 3000);
  assert.equal(geminiRetryAfterMs(null, 'not json'), undefined);
});
