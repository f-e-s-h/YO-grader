import { LlmError, LlmPart, LlmProvider, LlmRequest, LlmResult, LlmUsage } from './types';

/**
 * DeepSeek adapter (OpenAI-compatible Chat Completions).
 *
 * Reference: https://api-docs.deepseek.com/api/create-chat-completion/
 * - `deepseek-flash` is the model that accepts images, supports JSON output and a thinking mode.
 * - Images travel as base64 data URLs in `image_url` parts of a user message.
 * - Prompt caching is automatic and prefix-based; no cache objects to manage.
 *
 * The API key is read from DEEPSEEK_API_KEY and is never logged.
 */

export interface DeepSeekConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  maxAttempts: number;
  defaultTimeoutMs: number;
}

export function deepSeekConfigFromEnv(env: NodeJS.ProcessEnv = process.env): DeepSeekConfig {
  const apiKey = (env.DEEPSEEK_API_KEY || '').trim();
  if (!apiKey) {
    throw new LlmError('DEEPSEEK_API_KEY is not configured in the environment.', 401, false);
  }
  return {
    apiKey,
    baseUrl: (env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').replace(/\/+$/, ''),
    model: env.DEEPSEEK_MODEL || 'deepseek-flash',
    maxAttempts: Number(env.LLM_MAX_ATTEMPTS) || 3,
    defaultTimeoutMs: Number(env.LLM_TIMEOUT_MS) || 8 * 60 * 1000,
  };
}

/** USD per million tokens, from https://api-docs.deepseek.com/quick_start/pricing (checked 2026-11). */
const PRICES: Record<string, { hit: number; miss: number; out: number }> = {
  'deepseek-flash': { hit: 0.003, miss: 0.15, out: 0.6 },
  'deepseek-v4-pro': { hit: 0.022, miss: 0.66, out: 1.98 },
};

/** Peak hours cost double: 01:00–04:00 and 06:00–10:00 UTC, Monday to Friday. */
export function isPeakHour(date: Date): boolean {
  const day = date.getUTCDay();
  if (day === 0 || day === 6) return false;
  const h = date.getUTCHours();
  return (h >= 1 && h < 4) || (h >= 6 && h < 10);
}

export function estimateCostUsd(
  model: string,
  usage: { inputTokens: number; cachedInputTokens: number; outputTokens: number },
  date: Date = new Date()
): number {
  const price = PRICES[model] ?? PRICES['deepseek-flash'];
  const factor = isPeakHour(date) ? 2 : 1;
  const uncached = Math.max(0, usage.inputTokens - usage.cachedInputTokens);
  const usd =
    ((uncached * price.miss + usage.cachedInputTokens * price.hit + usage.outputTokens * price.out) / 1_000_000) *
    factor;
  return Math.round(usd * 1e6) / 1e6;
}

function toContent(parts: LlmPart[]): unknown[] {
  return parts.map((p) =>
    p.type === 'text'
      ? { type: 'text', text: p.text }
      : {
          type: 'image_url',
          image_url: { url: `data:${p.image.mimeType};base64,${p.image.data.toString('base64')}` },
        }
  );
}

export function buildDeepSeekBody(model: string, request: LlmRequest): Record<string, unknown> {
  const hasImages = request.parts.some((p) => p.type === 'image');
  const body: Record<string, unknown> = {
    model,
    messages: [
      { role: 'system', content: request.system },
      // A plain string when there are no images keeps the request small and cache-friendly.
      { role: 'user', content: hasImages ? toContent(request.parts) : request.parts.map((p) => (p as any).text).join('\n\n') },
    ],
    reasoning_effort: request.reasoning ?? 'high',
    stream: false,
  };
  if (request.maxOutputTokens) body.max_tokens = request.maxOutputTokens;
  if (request.json) body.response_format = { type: 'json_object' };
  return body;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function describeHttpError(status: number, detail: string): LlmError {
  const text = detail ? ` (${detail.slice(0, 300)})` : '';
  switch (status) {
    case 401:
      return new LlmError('DeepSeek rejected the API key. Check DEEPSEEK_API_KEY.', status, false);
    case 402:
      return new LlmError('The DeepSeek account has no balance left. Top up the account to continue.', status, false);
    case 400:
    case 422:
      return new LlmError(`DeepSeek rejected the request as invalid${text}.`, status, false);
    case 429:
      return new LlmError('DeepSeek rate limit reached.', status, true);
    default:
      return new LlmError(`DeepSeek returned HTTP ${status}${text}.`, status, status >= 500);
  }
}

export class DeepSeekProvider implements LlmProvider {
  readonly name = 'deepseek';

  constructor(
    private readonly config: DeepSeekConfig,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly wait: (ms: number) => Promise<unknown> = sleep
  ) {}

  get model(): string {
    return this.config.model;
  }

  async generate(request: LlmRequest): Promise<LlmResult> {
    const body = JSON.stringify(buildDeepSeekBody(this.config.model, request));
    let lastError: LlmError | undefined;

    for (let attempt = 1; attempt <= this.config.maxAttempts; attempt++) {
      try {
        return await this.attempt(request, body);
      } catch (err) {
        lastError = err instanceof LlmError ? err : new LlmError(String((err as any)?.message || err), undefined, true);
        if (!lastError.retryable || attempt === this.config.maxAttempts) break;
        const delay = 1500 * 2 ** (attempt - 1) + Math.random() * 500;
        console.warn(`[deepseek] ${request.label}: ${lastError.message} Retry ${attempt + 1}/${this.config.maxAttempts} in ${Math.round(delay)} ms.`);
        await this.wait(delay);
      }
    }
    throw lastError!;
  }

  private async attempt(request: LlmRequest, body: string): Promise<LlmResult> {
    const started = Date.now();
    let response: Response;
    try {
      response = await this.fetchImpl(`${this.config.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.config.apiKey}` },
        body,
        signal: AbortSignal.timeout(request.timeoutMs ?? this.config.defaultTimeoutMs),
      });
    } catch (err: any) {
      const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
      throw new LlmError(
        timedOut ? 'The DeepSeek request timed out.' : `Could not reach DeepSeek (${err?.cause?.code || err?.message || err}).`,
        undefined,
        true
      );
    }

    const raw = await response.text();
    if (!response.ok) {
      let detail = raw;
      try {
        detail = JSON.parse(raw)?.error?.message || raw;
      } catch {
        // keep raw text
      }
      throw describeHttpError(response.status, detail);
    }

    let data: any;
    try {
      data = JSON.parse(raw);
    } catch {
      throw new LlmError('DeepSeek returned a response that is not JSON.', response.status, true);
    }

    const choice = data?.choices?.[0];
    const text: string = choice?.message?.content ?? '';
    const finishReason: string = choice?.finish_reason ?? 'unknown';
    const usage = this.readUsage(data?.usage);
    console.log(
      `[deepseek] ${request.label}: ${finishReason}, ${usage.inputTokens} in (${usage.cachedInputTokens} cached), ` +
        `${usage.outputTokens} out, ~$${usage.estimatedCostUsd.toFixed(5)}, ${((Date.now() - started) / 1000).toFixed(1)} s`
    );

    if (finishReason === 'insufficient_system_resource') {
      throw new LlmError('DeepSeek interrupted the request for lack of capacity.', response.status, true);
    }
    // In JSON mode the API can return only whitespace even with finish_reason "stop" (see the docs).
    if (!text.trim() && finishReason !== 'length') {
      throw new LlmError('DeepSeek returned an empty answer.', response.status, true);
    }
    return { text, finishReason, model: data?.model || this.config.model, usage };
  }

  private readUsage(u: any): LlmUsage {
    const usage = {
      inputTokens: Number(u?.prompt_tokens) || 0,
      cachedInputTokens: Number(u?.prompt_cache_hit_tokens) || 0,
      outputTokens: Number(u?.completion_tokens) || 0,
    };
    return { ...usage, estimatedCostUsd: estimateCostUsd(this.config.model, usage), calls: 1 };
  }
}
