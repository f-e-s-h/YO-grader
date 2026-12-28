import type { ApiKeyCheck } from '@contract/types';
import { isApiKeyText } from '../envFile';

const DEEPSEEK_BALANCE_URL = 'https://api.deepseek.com/user/balance';
const CHECK_TIMEOUT_MS = 10_000;

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/** The balance to show: DeepSeek lists one per currency, so the first with money in it, else the first. */
function readBalance(body: any): ApiKeyCheck['balance'] {
  const balances = (Array.isArray(body?.balance_infos) ? body.balance_infos : [])
    .map((info: any) => ({ amount: Number.parseFloat(info?.total_balance), currency: info?.currency }))
    .filter((b: any) => Number.isFinite(b.amount) && typeof b.currency === 'string');
  return balances.find((b: any) => b.amount > 0) ?? balances[0];
}

/**
 * T12: asks DeepSeek for the key's balance, which costs nothing. Never throws and never passes on DeepSeek's own
 * message, since it quotes a part of the key.
 */
export async function checkDeepSeekKey(
  apiKey: string,
  fetchImpl: Fetch = (url, init) => fetch(url, init),
  timeoutMs = CHECK_TIMEOUT_MS
): Promise<Pick<ApiKeyCheck, 'result' | 'balance'>> {
  if (!isApiKeyText(apiKey)) return { result: 'invalid' };
  try {
    const response = await fetchImpl(DEEPSEEK_BALANCE_URL, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.status === 401 || response.status === 403) return { result: 'invalid' };
    if (response.status === 402) return { result: 'no_balance' };
    if (!response.ok) return { result: 'unreachable' };
    const body: any = await response.json();
    if (typeof body?.is_available !== 'boolean') return { result: 'unreachable' };
    const balance = readBalance(body);
    return { result: body.is_available ? 'ok' : 'no_balance', ...(balance ? { balance } : {}) };
  } catch {
    return { result: 'unreachable' };
  }
}
