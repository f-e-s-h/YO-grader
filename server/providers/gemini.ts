import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import type { ModelRequest } from '../grading/types';
import { TruncatedOutputError } from '../grading/errors';
import { parseRetryAfter } from '../grading/retry';

/** Models tried in order: when one is unavailable, grading falls back to the next. */
export const GEMINI_MODELS = ['gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash'] as const;

/** Price per 1,000,000 tokens, the same for every model in the cascade. Thinking tokens bill as output. */
const PRICE_PER_MILLION_TOKENS = { input: 0.75, output: 3.75 };

interface UsageMetadata {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
}

/** Logs one request's token use and estimated cost to the server console. */
function logGeminiUsage(model: string, usage: UsageMetadata | undefined): void {
  const input = usage?.promptTokenCount ?? 0;
  const output = (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0);
  const cost = (input * PRICE_PER_MILLION_TOKENS.input + output * PRICE_PER_MILLION_TOKENS.output) / 1_000_000;
  console.log(
    `[Gemini usage] ${model}: ${input.toLocaleString('en-US')} input + ${output.toLocaleString('en-US')} output tokens, about $${cost.toFixed(4)}`
  );
}

let aiClient: GoogleGenAI | null = null;

function getGenAI(): GoogleGenAI {
  if (!aiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY is not configured in the environment.');
    }
    aiClient = new GoogleGenAI({ apiKey });
  }
  return aiClient;
}

/**
 * The wait a Gemini error asks for: the Retry-After header, else the RetryInfo `retryDelay`
 * ("30s") in the error body, which the SDK puts in the error message as JSON.
 */
export function geminiRetryAfterMs(headerValue: string | null, message: string): number | undefined {
  const fromHeader = parseRetryAfter(headerValue);
  if (fromHeader !== undefined) return fromHeader;
  try {
    const body = JSON.parse(message.slice(message.indexOf('{')));
    const details: any[] = body?.error?.details ?? [];
    const delay = details.find((d) => String(d?.['@type'] ?? '').endsWith('RetryInfo'))?.retryDelay;
    const match = typeof delay === 'string' ? /^(\d+(?:\.\d+)?)s$/.exec(delay) : null;
    return match ? Math.round(Number(match[1]) * 1000) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The reply text of a generateContent response. A MAX_TOKENS stop means the JSON was cut off,
 * which throws a TruncatedOutputError so the cascade moves on to the next model.
 */
export function geminiReplyText(model: string, response: any): string {
  if (response?.candidates?.[0]?.finishReason === 'MAX_TOKENS') throw new TruncatedOutputError('Gemini', model);
  return response?.text || '';
}

/**
 * Sends one grading request to a Gemini model and returns its reply text (JSON). `signal` is the
 * grading deadline: when it aborts, so does the request.
 */
export async function callGemini(model: string, request: ModelRequest, signal?: AbortSignal): Promise<string> {
  // The SDK's ApiError has the status but not the headers: keep Retry-After from the response.
  let retryAfterHeader: string | null = null;
  const fetchKeepingRetryAfter: typeof fetch = async (input, init) => {
    const res = await globalThis.fetch(input, init);
    retryAfterHeader = res.ok ? null : res.headers.get('retry-after');
    return res;
  };

  let response;
  try {
    response = await getGenAI().models.generateContent({
      model,
      contents: [
        { text: request.userPrompt },
        ...request.images.map((img) => ({
          inlineData: { data: img.dataBase64, mimeType: img.mimeType },
          mediaResolution: { level: 'MEDIA_RESOLUTION_HIGH' },
        })),
      ] as any[],
      config: {
        systemInstruction: request.systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
        responseMimeType: 'application/json',
        maxOutputTokens: 8192,
        temperature: 0.1,
        abortSignal: signal,
        httpOptions: { fetch: fetchKeepingRetryAfter },
      },
    });
  } catch (err: any) {
    if (typeof err?.status === 'number' && err.retryAfterMs === undefined) {
      const retryAfterMs = geminiRetryAfterMs(retryAfterHeader, String(err.message ?? ''));
      if (retryAfterMs !== undefined) err.retryAfterMs = retryAfterMs;
    }
    throw err;
  }
  logGeminiUsage(model, response.usageMetadata);
  return geminiReplyText(model, response);
}
