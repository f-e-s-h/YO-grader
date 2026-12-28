import { RETRYABLE_STATUSES, errorStatus, isConnectionError } from './errors';

/**
 * Milliseconds to wait from a Retry-After header: delay-seconds or an HTTP date. Undefined when
 * the header is missing or unreadable.
 */
export function parseRetryAfter(value: string | null | undefined, now = Date.now()): number | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (/^\d+(\.\d+)?$/.test(trimmed)) return Math.round(Number(trimmed) * 1000);
  const date = Date.parse(trimmed);
  return Number.isNaN(date) ? undefined : Math.max(0, date - now);
}

export interface RetryOptions {
  /** Epoch ms after which no retry starts: a wait that would end past it is skipped and the error thrown. */
  deadline?: number;
  /** For tests. */
  sleep?: (ms: number) => Promise<void>;
}

/** L14: the wait before the one new try after a dropped connection. */
const RECONNECT_DELAY_MS = 1000;

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Runs an AI API call, retrying when the error's HTTP status is retryable (429, 500, 502, 503, 504).
 * The wait is the error's Retry-After when it has one, else exponential backoff with jitter. Errors
 * without a retryable status (bad key, truncated reply, abort) are thrown at once, except that a dropped connection
 * (L14) is tried once more after a second.
 */
export async function callWithRetry<T>(
  operation: (attempt: number) => Promise<T>,
  maxRetries = 3,
  baseDelayMs = 2000,
  contextName = 'AI API',
  options: RetryOptions = {}
): Promise<T> {
  const sleep = options.sleep ?? defaultSleep;
  let reconnected = false;
  for (let attempt = 1; ; attempt++) {
    try {
      return await operation(attempt);
    } catch (err: any) {
      const status = errorStatus(err);
      const dropped = !reconnected && isConnectionError(err);
      const retryable = dropped || (status !== undefined && RETRYABLE_STATUSES.has(status));
      if (!retryable || attempt >= maxRetries) throw err;
      if (dropped) reconnected = true;

      const retryAfterMs = typeof err?.retryAfterMs === 'number' ? err.retryAfterMs : undefined;
      const delay = dropped
        ? RECONNECT_DELAY_MS
        : (retryAfterMs ?? baseDelayMs * Math.pow(2, attempt - 1) + Math.random() * 800);
      const reason = dropped ? 'connection dropped' : status;
      if (options.deadline !== undefined && Date.now() + delay >= options.deadline) {
        console.warn(`[${contextName}] ${reason}: a retry in ${Math.round(delay)} ms would pass the deadline.`);
        throw err;
      }
      console.warn(
        `[${contextName}] ${reason}${retryAfterMs !== undefined ? ' (Retry-After)' : ''}. ` +
          `Retrying attempt ${attempt + 1}/${maxRetries} in ${Math.round(delay)}ms...`
      );
      await sleep(delay);
    }
  }
}
