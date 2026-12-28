import { ApiKeyCheck, ApiKeysResponse } from '@contract/types';

/** T12. `rejected`: the text can't be a key (HTTP 400), which the page explains in its own language. */
export type ApiKeysResult = { ok: true; key: ApiKeyCheck } | { ok: false; error: string; rejected: boolean };

/** Reads the reply of the API key routes: the DeepSeek key's state, or the server's error (or the HTTP status). */
export function readApiKeysResponse(httpStatus: number, body: unknown): ApiKeysResult {
  const data = body as Partial<Extract<ApiKeysResponse, { success: true }>> & { error?: unknown };
  const key = Array.isArray(data?.keys) ? data.keys.find((k) => k?.provider === 'DeepSeek') : undefined;
  if (data?.success === true && key) return { ok: true, key };
  const error = typeof data?.error === 'string' && data.error ? data.error : `HTTP ${httpStatus}`;
  return { ok: false, error, rejected: httpStatus === 400 };
}

async function call(method: 'PUT' | 'POST', url: string, body: object): Promise<ApiKeysResult> {
  try {
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
    });
    return readApiKeysResponse(res.status, await res.json().catch(() => null));
  } catch (error: any) {
    return { ok: false, error: error?.message || 'Network error', rejected: false };
  }
}

/** Saves the DeepSeek key ("" removes it). Never throws. */
export const saveApiKey = (deepseek: string) => call('PUT', '/api/settings/api-keys', { deepseek });

/** Tests the saved key with DeepSeek. Never throws. */
export const testApiKey = () => call('POST', '/api/health/check-keys', {});

/** Below this the page suggests a top-up. DeepSeek bills in dollars or yuan. */
const LOW_BALANCE: Record<string, number> = { USD: 1, CNY: 7 };

export function isLowBalance(balance: ApiKeyCheck['balance']): boolean {
  return balance !== undefined && balance.amount < (LOW_BALANCE[balance.currency] ?? 0);
}

/** "5,32 $" in Finnish, "$5.32" in English; the plain code when the currency is unknown. */
export function formatBalance(balance: NonNullable<ApiKeyCheck['balance']>, locale: string): string {
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: balance.currency,
      currencyDisplay: 'narrowSymbol',
    }).format(balance.amount);
  } catch {
    return `${balance.amount} ${balance.currency}`;
  }
}
