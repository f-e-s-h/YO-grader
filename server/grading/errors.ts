import type { ProviderName } from './types';

/** T12: where a key is added or changed. */
export const SETUP_URL = 'http://localhost:3000/#/setup';

export const NO_API_KEY_MESSAGE = 'No AI API key is configured';
/** T25: the same, when `.env` has only a Gemini key, which graded until 0.5. */
export const GEMINI_REMOVED_MESSAGE = 'Only a Gemini API key is configured';

/** A provider answered with an HTTP error. `status` decides retries; `retryAfterMs` comes from Retry-After. */
export class ProviderHttpError extends Error {
  readonly status: number;
  readonly provider: ProviderName;
  readonly retryAfterMs?: number;

  constructor(provider: ProviderName, status: number, message: string, retryAfterMs?: number) {
    super(message);
    this.name = 'ProviderHttpError';
    this.provider = provider;
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

/** The model stopped at its output limit, so its JSON is cut off: never save it as a grade. */
export class TruncatedOutputError extends Error {
  readonly provider: ProviderName;
  readonly model: string;

  constructor(provider: ProviderName, model: string) {
    super(`${provider} model ${model} stopped at its output-token limit; the reply is truncated.`);
    this.name = 'TruncatedOutputError';
    this.provider = provider;
    this.model = model;
  }
}

/** The whole cascade ran past GRADING_DEADLINE_MS. */
export class DeadlineExceededError extends Error {
  constructor(deadlineMs: number, options?: { cause?: unknown }) {
    super(`Grading took too long: stopped after ${Math.round(deadlineMs / 1000)} s.`, options);
    this.name = 'DeadlineExceededError';
  }
}

/** HTTP statuses worth retrying: rate limit, overload, and transient server or gateway errors. */
export const RETRYABLE_STATUSES: ReadonlySet<number> = new Set([429, 500, 502, 503, 504]);

/** The HTTP status of a provider error: ours carry `status`. */
export function errorStatus(err: unknown): number | undefined {
  const status = (err as any)?.status;
  return typeof status === 'number' && Number.isInteger(status) ? status : undefined;
}

const CONNECTION_CODES = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'ECONNABORTED',
  'EPIPE',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EAI_AGAIN',
  'UND_ERR_SOCKET',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
]);

/**
 * L14: the connection failed or dropped, so there is no HTTP status. `fetch` then throws a TypeError ("fetch failed",
 * or "terminated" when it dropped during the reply) with the network error as its `cause`.
 */
export function isConnectionError(err: unknown): boolean {
  if (errorStatus(err) !== undefined) return false;
  const { cause, code } = (err ?? {}) as { cause?: { code?: unknown }; code?: unknown };
  if (CONNECTION_CODES.has(String(cause?.code ?? code))) return true;
  return err instanceof TypeError && /^(fetch failed|terminated)$/.test(err.message);
}

/** A message the student can act on, for the job's `error` field. API keys never appear in it. */
export function formatFriendlyErrorMessage(err: any): string {
  const rawMsg = err?.message || String(err || '');
  if (rawMsg.includes(NO_API_KEY_MESSAGE)) {
    return `No AI API key is set: add your DeepSeek key on YO Grader's Setup page (${SETUP_URL}).`;
  }
  if (rawMsg.includes(GEMINI_REMOVED_MESSAGE)) {
    return `YO Grader no longer grades with Gemini, so GEMINI_API_KEY is not used. Add a DeepSeek key on YO Grader's Setup page (${SETUP_URL}).`;
  }
  if (err instanceof DeadlineExceededError) {
    return 'Grading took too long (over 3.5 minutes), so it was stopped. The AI service may be busy: try again in a few moments.';
  }
  if (err instanceof TruncatedOutputError) {
    return "The AI's reply was cut off before it finished (output limit reached), and no backup model could finish it. Try again.";
  }
  const status = errorStatus(err);
  const provider = err?.provider;
  if (provider === 'DeepSeek' && status === 401) {
    return `DeepSeek doesn't accept your API key. Check it on YO Grader's Setup page (${SETUP_URL}).`;
  }
  if (provider === 'DeepSeek' && status === 402) {
    return 'Your DeepSeek balance has run out (402). Top up at platform.deepseek.com and try again.';
  }
  if (isConnectionError(err)) {
    return "YO Grader couldn't reach DeepSeek. Check your internet connection and try again.";
  }
  if (status === 503) {
    return 'The AI service is currently experiencing high demand (503). Automatic retries and model cascading were attempted. Please try again in a few moments.';
  }
  if (status === 429) {
    return 'The AI rate limit was reached. Please wait a few moments before trying again.';
  }
  if (status === 500 || status === 502 || status === 504) {
    return `The AI service had a temporary server error (${status}). Automatic retries and model cascading were attempted. Please try again in a few moments.`;
  }
  try {
    const jsonCandidate = rawMsg.slice(rawMsg.indexOf('{'));
    const parsed = JSON.parse(jsonCandidate);
    if (parsed?.error?.message) {
      return parsed.error.message;
    }
  } catch {
    // Not JSON: use the message as it is.
  }
  return rawMsg;
}
