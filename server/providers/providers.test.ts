import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { callDeepSeek, deepSeekReplyText } from './deepseek';
import { ProviderHttpError, TruncatedOutputError } from '../grading/errors';
import type { GraderUsage } from '@contract/types';
import { withCost } from './deepseekPrices';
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

test('T16: the tokens of a reply reach onUsage with their cost; without counts nothing does', async () => {
  process.env.DEEPSEEK_API_KEY = 'test-key';
  const choices = [{ finish_reason: 'stop', message: { content: '{}' } }];
  const seen: GraderUsage[] = [];
  const counted = { ...request, onUsage: (usage: GraderUsage) => void seen.push(usage) };
  const usage = {
    prompt_tokens: 5000,
    prompt_cache_hit_tokens: 4000,
    completion_tokens: 2000,
    completion_tokens_details: { reasoning_tokens: 1500 },
  };
  stubFetch({ choices, usage });
  await callDeepSeek('deepseek-v4-pro', counted);
  stubFetch({ choices });
  await callDeepSeek('deepseek-v4-pro', counted);
  assert.equal(seen.length, 1);
  const { costUsd, ...tokens } = seen[0];
  assert.deepEqual(tokens, {
    inputTokens: 5000,
    cachedInputTokens: 4000,
    outputTokens: 2000,
    reasoningTokens: 1500,
  });
  assert.ok(costUsd! > 0);
});

test('T16: the cost follows the price list, its peak hours and DEEPSEEK_PRICES', () => {
  const usage = { inputTokens: 1_000_000, cachedInputTokens: 500_000, outputTokens: 1_000_000 };
  const cost = (model: string, at: string, env: NodeJS.ProcessEnv = {}) =>
    withCost(usage, model, new Date(at), env).costUsd;
  const offPeak = '2026-12-28T12:00:00Z'; // A Monday.
  assert.equal(cost('deepseek-v4-pro', offPeak), 2.321); // 0.5 × 0.022 + 0.5 × 0.66 + 1.98
  assert.equal(cost('deepseek-v4-pro', '2026-12-28T06:00:00Z'), 4.642);
  assert.equal(cost('deepseek-v4-pro', '2026-12-28T10:00:00Z'), 2.321);
  assert.equal(cost('deepseek-v4-pro', '2026-12-27T06:00:00Z'), 2.321, 'a Sunday');
  assert.equal(cost('new-model', offPeak), undefined, 'never a made-up cost');
  assert.equal(cost('toString', offPeak), undefined);
  const env = { DEEPSEEK_PRICES: 'deepseek-flash=0/1/2, new-model = 0.1 / 1 / 3, broken=1/2, x=a/b/c' };
  assert.equal(cost('new-model', offPeak, env), 3.55);
  assert.equal(cost('deepseek-flash', offPeak, env), 2.5);
  assert.equal(cost('broken', offPeak, env), undefined);
  assert.equal(cost('deepseek-v4-pro', offPeak, env), 2.321);
});
