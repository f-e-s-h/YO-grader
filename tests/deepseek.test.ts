import { describe, expect, it, vi } from 'vitest';
import { DeepSeekProvider, buildDeepSeekBody, deepSeekConfigFromEnv, estimateCostUsd, isPeakHour } from '../server/llm/deepseek';
import { LlmError, LlmRequest } from '../server/llm/types';

const config = { apiKey: 'test-key', baseUrl: 'https://api.deepseek.test', model: 'deepseek-flash', maxAttempts: 3, defaultTimeoutMs: 5000 };

const ok = (content: string, finish_reason = 'stop') =>
  new Response(
    JSON.stringify({
      model: 'deepseek-flash',
      choices: [{ message: { content }, finish_reason }],
      usage: { prompt_tokens: 1000, prompt_cache_hit_tokens: 400, prompt_cache_miss_tokens: 600, completion_tokens: 200 },
    }),
    { status: 200 }
  );
const fail = (status: number, message = 'nope') => new Response(JSON.stringify({ error: { message } }), { status });

const request: LlmRequest = { label: 'test', system: 'sys', parts: [{ type: 'text', text: 'hello' }] };
const noWait = async () => {};

describe('DeepSeek request body', () => {
  it('sends images as base64 data URLs in order, with JSON mode and reasoning effort', () => {
    const body: any = buildDeepSeekBody('deepseek-flash', {
      label: 'x',
      system: 'sys',
      json: true,
      reasoning: 'none',
      maxOutputTokens: 123,
      parts: [
        { type: 'text', text: 'before' },
        { type: 'image', image: { mimeType: 'image/jpeg', data: Buffer.from('abc') } },
        { type: 'text', text: 'after' },
      ],
    });
    expect(body.model).toBe('deepseek-flash');
    expect(body.messages[0]).toEqual({ role: 'system', content: 'sys' });
    expect(body.messages[1].content).toEqual([
      { type: 'text', text: 'before' },
      { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${Buffer.from('abc').toString('base64')}` } },
      { type: 'text', text: 'after' },
    ]);
    expect(body.response_format).toEqual({ type: 'json_object' });
    expect(body.reasoning_effort).toBe('none');
    expect(body.max_tokens).toBe(123);
  });

  it('sends a plain string when there are no images', () => {
    const body: any = buildDeepSeekBody('deepseek-flash', request);
    expect(body.messages[1].content).toBe('hello');
    expect(body.response_format).toBeUndefined();
  });
});

describe('DeepSeek provider', () => {
  it('returns text and usage, and sends the key only in the Authorization header', async () => {
    const fetchMock = vi.fn(async () => ok('answer'));
    const result = await new DeepSeekProvider(config, fetchMock as any, noWait).generate(request);
    expect(result.text).toBe('answer');
    expect(result.usage).toMatchObject({ inputTokens: 1000, cachedInputTokens: 400, outputTokens: 200, calls: 1 });
    const [url, init] = fetchMock.mock.calls[0] as any;
    expect(url).toBe('https://api.deepseek.test/chat/completions');
    expect(init.headers.Authorization).toBe('Bearer test-key');
    expect(init.body).not.toContain('test-key');
  });

  it('retries rate limits and server errors, then succeeds', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(fail(429)).mockResolvedValueOnce(fail(503)).mockResolvedValueOnce(ok('done'));
    const result = await new DeepSeekProvider(config, fetchMock as any, noWait).generate(request);
    expect(result.text).toBe('done');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it.each([
    [401, /API key/],
    [402, /balance/],
    [400, /invalid/],
    [422, /invalid/],
  ])('does not retry HTTP %i', async (status, message) => {
    const fetchMock = vi.fn(async () => fail(status));
    await expect(new DeepSeekProvider(config, fetchMock as any, noWait).generate(request)).rejects.toThrow(message);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('gives up after the configured number of attempts', async () => {
    const fetchMock = vi.fn(async () => fail(500));
    await expect(new DeepSeekProvider(config, fetchMock as any, noWait).generate(request)).rejects.toBeInstanceOf(LlmError);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('retries a network failure and an empty answer', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error('fetch failed'), { cause: { code: 'ECONNRESET' } }))
      .mockResolvedValueOnce(ok('   '))
      .mockResolvedValueOnce(ok('{"a":1}'));
    const result = await new DeepSeekProvider(config, fetchMock as any, noWait).generate({ ...request, json: true });
    expect(result.text).toBe('{"a":1}');
  });

  it('returns a cut-off answer with finishReason "length" for the caller to handle', async () => {
    const fetchMock = vi.fn(async () => ok('{"tasks": [', 'length'));
    const result = await new DeepSeekProvider(config, fetchMock as any, noWait).generate(request);
    expect(result.finishReason).toBe('length');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('never puts the API key in an error message', async () => {
    const fetchMock = vi.fn(async () => fail(401, 'Authentication Fails'));
    const err = await new DeepSeekProvider(config, fetchMock as any, noWait).generate(request).catch((e) => e);
    expect(String(err.message)).not.toContain('test-key');
  });
});

describe('DeepSeek configuration and cost', () => {
  it('requires DEEPSEEK_API_KEY', () => {
    expect(() => deepSeekConfigFromEnv({} as any)).toThrow(/DEEPSEEK_API_KEY/);
  });
  it('defaults to deepseek-flash and the official base URL', () => {
    const c = deepSeekConfigFromEnv({ DEEPSEEK_API_KEY: 'k' } as any);
    expect(c.model).toBe('deepseek-flash');
    expect(c.baseUrl).toBe('https://api.deepseek.com');
  });
  it('knows the peak hours (UTC, weekdays)', () => {
    expect(isPeakHour(new Date('2026-11-10T08:30:00Z'))).toBe(true); // Tuesday
    expect(isPeakHour(new Date('2026-11-10T12:00:00Z'))).toBe(false);
    expect(isPeakHour(new Date('2026-11-14T08:30:00Z'))).toBe(false); // Saturday
  });
  it('prices cached input, uncached input and output separately, double at peak', () => {
    const usage = { inputTokens: 1_000_000, cachedInputTokens: 400_000, outputTokens: 100_000 };
    const offPeak = estimateCostUsd('deepseek-flash', usage, new Date('2026-11-10T12:00:00Z'));
    expect(offPeak).toBeCloseTo(0.6 * 0.15 + 0.4 * 0.003 + 0.1 * 0.6, 6);
    expect(estimateCostUsd('deepseek-flash', usage, new Date('2026-11-10T08:30:00Z'))).toBeCloseTo(offPeak * 2, 6);
  });
});
