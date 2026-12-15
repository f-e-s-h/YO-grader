import type { SkillTrendDetail } from '@domain/progress';

/**
 * T7: the number next to a skill's trend arrow, in whole percentage points: the change behind its direction (the mean
 * of the last 30 days minus the mean of the 30 days before, `TREND_RULE` in `@domain/progress`), so it always has the
 * arrow's sign. The contract's `change` spans every point and can point the other way, so it isn't shown. Null when
 * either window is empty.
 */
export function trendDelta(trend: SkillTrendDetail): number | null {
  if (trend.recentAverage === null || trend.previousAverage === null) return null;
  return Math.round(trend.recentAverage - trend.previousAverage);
}
