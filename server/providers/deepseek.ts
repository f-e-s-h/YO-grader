import type { GraderUsage } from '@contract/types';
import type { ModelRequest } from '../grading/types';
import { ProviderHttpError, TruncatedOutputError } from '../grading/errors';
import { parseRetryAfter } from '../grading/retry';
import { withCost } from './deepseekPrices';

const DEEPSEEK_CHAT_URL = 'https://api.deepseek.com/chat/completions';

/** L16: a comma list of model names from `.env`; undefined when it is empty or has no usable name. */
function modelList(value: string | undefined): string[] | undefined {
  const names = (value ?? '').split(',').map((name) => name.trim());
  const usable = [...new Set(names.filter((name) => /^[\w.:/-]+$/.test(name)))];
  return usable.length > 0 ? usable : undefined;
}

/**
 * The DeepSeek models for one answer, in order. deepseek-v4-pro reads text only and silently
 * ignores images, so an answer with pasted screenshots goes to deepseek-flash, which can see them.
 * Text answers get deepseek-flash as their backup.
 *
 * L16: `DEEPSEEK_MODELS` and `DEEPSEEK_IMAGE_MODELS` in `.env` replace the two lists, for when DeepSeek retires a model
 * before YO Grader is updated. They are separate because a text-only model would grade without seeing the screenshots.
 */
export function deepSeekModelsFor(hasImages: boolean, env: NodeJS.ProcessEnv = process.env): string[] {
  return hasImages
    ? (modelList(env.DEEPSEEK_IMAGE_MODELS) ?? ['deepseek-flash'])
    : (modelList(env.DEEPSEEK_MODELS) ?? ['deepseek-v4-pro', 'deepseek-flash']);
}

/** T28: the model for small jobs such as labelling: the last text model, which is the light one. */
export function deepSeekLightModel(env: NodeJS.ProcessEnv = process.env): string {
  return deepSeekModelsFor(false, env).at(-1)!;
}

interface DeepSeekUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  prompt_cache_hit_tokens?: number;
  completion_tokens_details?: { reasoning_tokens?: number };
}

/** T16: DeepSeek's token counts in the contract's shape; undefined when the reply has none. */
function readUsage(usage: DeepSeekUsage | undefined): GraderUsage | undefined {
  const count = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : undefined);
  const inputTokens = count(usage?.prompt_tokens);
  const outputTokens = count(usage?.completion_tokens);
  if (inputTokens === undefined || outputTokens === undefined) return undefined;
  const cachedInputTokens = count(usage?.prompt_cache_hit_tokens);
  const reasoningTokens = count(usage?.completion_tokens_details?.reasoning_tokens);
  return {
    inputTokens,
    ...(cachedInputTokens !== undefined ? { cachedInputTokens } : {}),
    outputTokens,
    ...(reasoningTokens !== undefined ? { reasoningTokens } : {}),
  };
}

/** Logs one request's token use to the server console. Reasoning tokens are part of the output. */
function logDeepSeekUsage(model: string, usage: DeepSeekUsage | undefined): void {
  const n = (count: number | undefined) => (count ?? 0).toLocaleString('en-US');
  console.log(
    `[DeepSeek usage] ${model}: ${n(usage?.prompt_tokens)} input (${n(usage?.prompt_cache_hit_tokens)} cached) + ` +
      `${n(usage?.completion_tokens)} output tokens (${n(usage?.completion_tokens_details?.reasoning_tokens)} reasoning)`
  );
}

/**
 * The reply text of a chat-completions body. A `length` stop means the output-token limit cut the
 * JSON off, which throws a TruncatedOutputError so the cascade moves on to the next model.
 */
export function deepSeekReplyText(model: string, body: any): string {
  const choice = body?.choices?.[0];
  if (choice?.finish_reason === 'length') throw new TruncatedOutputError('DeepSeek', model);
  return choice?.message?.content || '';
}

/**
 * Sends one grading request to a DeepSeek model and returns its reply text (JSON). `signal` is the
 * grading deadline: when it aborts, so does the request.
 */
export async function callDeepSeek(model: string, request: ModelRequest, signal?: AbortSignal): Promise<string> {
  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) throw new Error('DEEPSEEK_API_KEY is not configured in the environment.');

  const userContent =
    request.images.length === 0
      ? request.userPrompt
      : [
          { type: 'text', text: request.userPrompt },
          ...request.images.map((img) => ({
            type: 'image_url',
            image_url: { url: `data:${img.mimeType};base64,${img.dataBase64}` },
          })),
        ];

  const response = await fetch(DEEPSEEK_CHAT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: request.systemInstruction },
        { role: 'user', content: userContent },
      ],
      response_format: { type: 'json_object' },
      ...(request.quick ? { thinking: { type: 'disabled' } } : { reasoning_effort: 'high' }),
      // Reasoning counts toward this limit, so it is well above the JSON reply's own length.
      max_tokens: 32768,
      temperature: 0.1,
    }),
    signal,
  });

  const body: any = await response.json().catch((error) => {
    // Not JSON is an empty reply; a connection that dropped (L14) or the deadline must not look like one.
    if (response.ok && !(error instanceof SyntaxError)) throw error;
    return null;
  });
  if (!response.ok) {
    throw new ProviderHttpError(
      'DeepSeek',
      response.status,
      `DeepSeek API error ${response.status}: ${body?.error?.message || response.statusText}`,
      parseRetryAfter(response.headers.get('retry-after'))
    );
  }
  logDeepSeekUsage(model, body?.usage);
  const usage = readUsage(body?.usage);
  if (usage) request.onUsage?.(withCost(usage, model));
  return deepSeekReplyText(model, body);
}
