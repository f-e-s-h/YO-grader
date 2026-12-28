/** T16: what grading has cost, from the costs saved with the grades. */
import type { RevisionGradingResult } from '@contract/types';

export interface CostSummary {
  costUsd: number;
  /** How many gradings the sum holds, the replaced ones included. */
  count: number;
  /** Gradings in the period whose cost isn't known: made before 0.9.0, or by a model without a known price. */
  unknown: number;
}

/**
 * What the gradings from `since` (milliseconds) to now cost. A regraded task counts every time it was graded. Not in the
 * sum: deleted grades, gradings that failed, and labelling an opened exam's tasks (T28), which costs well under a cent.
 */
export function costSummary(grades: RevisionGradingResult[], { since }: { since: number }): CostSummary {
  const summary: CostSummary = { costUsd: 0, count: 0, unknown: 0 };
  const add = (createdAt: string, costUsd: unknown) => {
    if (!(Date.parse(createdAt) >= since)) return;
    if (typeof costUsd === 'number' && Number.isFinite(costUsd)) {
      summary.costUsd += costUsd;
      summary.count++;
    } else summary.unknown++;
  };
  for (const grade of grades) {
    add(grade.createdAt, grade.grader?.usage?.costUsd);
    for (const attempt of grade.attempts ?? []) add(attempt.createdAt, attempt.costUsd);
  }
  return summary;
}

/**
 * A cost in dollars, in the reader's own number format: "0,34 $" / "$0.34". Below 10 cents it is given in cents with one
 * decimal ("1,3 ¢"), since one grade costs about a cent.
 */
export function formatCost(costUsd: number, locale: string): string {
  if (costUsd > 0 && costUsd < 0.1) {
    const cents = Math.max(0.1, costUsd * 100);
    const number = cents.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    return locale.startsWith('fi') ? `${number} ¢` : `${number}¢`;
  }
  return costUsd.toLocaleString(locale, { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol' });
}
