import type { GraderUsage } from '@contract/types';

/** Dollars per million tokens, at DeepSeek's off-peak rate. */
export interface ModelPrice {
  cachedInput: number;
  input: number;
  output: number;
}

/** From https://api-docs.deepseek.com/quick_start/pricing/, read on 28 December 2026. Peak hours cost double. */
const PRICES: Record<string, ModelPrice> = {
  'deepseek-flash': { cachedInput: 0.003, input: 0.15, output: 0.6 },
  'deepseek-v4-pro': { cachedInput: 0.022, input: 0.66, output: 1.98 },
};
const PEAK_FACTOR = 2;

/**
 * Peak hours are 01:00–04:00 and 06:00–10:00 UTC from Monday to Friday. Chinese public holidays are off-peak too, but
 * aren't known here, so a grade made on one is estimated too high.
 */
export function isPeakHour(at: Date): boolean {
  const day = at.getUTCDay();
  const hour = at.getUTCHours();
  return day >= 1 && day <= 5 && ((hour >= 1 && hour < 4) || (hour >= 6 && hour < 10));
}

/**
 * T16: `DEEPSEEK_PRICES` in `.env` adds or replaces prices, for a new model or a price change before YO Grader is
 * updated: `model=cached/input/output`, separated by commas, in dollars per million tokens off-peak.
 */
function priceOf(model: string, env: NodeJS.ProcessEnv): ModelPrice | undefined {
  for (const entry of (env.DEEPSEEK_PRICES ?? '').split(',')) {
    const [name, prices = ''] = entry.split('=').map((part) => part.trim());
    const [cachedInput, input, output] = prices.split('/').map((n) => (n.trim() ? Number(n) : NaN));
    if (name === model && [cachedInput, input, output].every((n) => Number.isFinite(n) && n >= 0)) {
      return { cachedInput, input, output };
    }
  }
  return Object.hasOwn(PRICES, model) ? PRICES[model] : undefined;
}

/** T16: the tokens of one call with its estimated cost, when the model's price is known. */
export function withCost(
  usage: GraderUsage,
  model: string,
  at: Date = new Date(),
  env: NodeJS.ProcessEnv = process.env
): GraderUsage {
  const price = priceOf(model, env);
  if (!price) return usage;
  const cached = Math.min(usage.cachedInputTokens ?? 0, usage.inputTokens);
  const dollars =
    (cached * price.cachedInput + (usage.inputTokens - cached) * price.input + usage.outputTokens * price.output) / 1e6;
  return { ...usage, costUsd: Number((dollars * (isPeakHour(at) ? PEAK_FACTOR : 1)).toFixed(6)) };
}
