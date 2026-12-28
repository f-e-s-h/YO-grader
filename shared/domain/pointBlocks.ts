/**
 * Point blocks: a score drawn as one small square per point, filled for each point earned. The app's practice
 * queue, grade page and the extension's panel draw the same layout, so the rules live here.
 *
 * - One group of blocks per HVP criterion when the criteria's allocations add up to the grade's maximum;
 *   otherwise one group for the whole score.
 * - Half points (1,5 p) give a half-filled block. Other fractions round to the nearest half.
 * - Scores with more than `POINT_BLOCK_LIMIT` points, or a maximum that isn't a whole number, get no blocks
 *   (null): the number alone is clearer than a long row of squares.
 */
import type { RevisionCriterionItem, RevisionGradingResult } from '@contract/types';
import { effectiveScore } from './correction';

/** The most points drawn as blocks. YO tasks are worth 6, 12 or 15 points; a sum of tasks is not drawn. */
export const POINT_BLOCK_LIMIT = 20;

export type PointBlock = 'full' | 'half' | 'empty';

export interface PointBlockGroup {
  /** The criterion this group stands for; missing for a single whole-score group. */
  label?: string;
  blocks: PointBlock[];
}

export interface PointBlockLayout {
  groups: PointBlockGroup[];
  /** Points earned, rounded to the nearest half, as the blocks show them. */
  earned: number;
  max: number;
}

const isWhole = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0;
const isScore = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const toHalf = (n: number) => Math.round(n * 2) / 2;

/** The blocks for `earned` of `max` points: full blocks first, then a half block, then empty ones. */
export function pointBlocks(earned: number, max: number): PointBlock[] {
  if (!isWhole(max)) return [];
  const value = Math.min(max, Math.max(0, toHalf(isScore(earned) ? earned : 0)));
  const full = Math.floor(value);
  return Array.from({ length: max }, (_, i) => (i < full ? 'full' : i === full && value > full ? 'half' : 'empty'));
}

/**
 * The blocks for one HVP criterion (the grade page's criteria table), or null when its allocation is not a whole
 * number from 1 to `POINT_BLOCK_LIMIT`.
 */
export function criterionBlocks(item: RevisionCriterionItem): PointBlock[] | null {
  const max = item?.pointsAllocated;
  if (!isWhole(max) || max < 1 || max > POINT_BLOCK_LIMIT) return null;
  return pointBlocks(item.pointsEarned, max);
}

/**
 * The blocks for a score of `earned` / `max`, grouped by `criteria` when their allocations add up to `max`
 * (criteria with 0 points are left out). Null when `max` is not a whole number from 1 to `POINT_BLOCK_LIMIT`.
 */
export function pointBlockLayout(
  earned: number,
  max: number,
  criteria?: readonly RevisionCriterionItem[]
): PointBlockLayout | null {
  if (!isWhole(max) || max < 1 || max > POINT_BLOCK_LIMIT) return null;
  const total = Math.min(max, Math.max(0, toHalf(isScore(earned) ? earned : 0)));

  const items = (Array.isArray(criteria) ? criteria : []).filter((c) => c && isWhole(c.pointsAllocated));
  const allocated = items.reduce((sum, c) => sum + c.pointsAllocated, 0);
  const allValid = Array.isArray(criteria) && items.length === criteria.length;
  if (allValid && items.length > 1 && allocated === max) {
    const groups = items
      .filter((c) => c.pointsAllocated > 0)
      .map((c) => ({ label: c.criterion, blocks: pointBlocks(c.pointsEarned, c.pointsAllocated) }));
    const shown = groups.reduce((sum, g) => sum + g.blocks.reduce((s, b) => s + blockValue(b), 0), 0);
    // The criteria must tell the same story as the total; if they don't, the total wins.
    if (shown === total) return { groups, earned: total, max };
  }
  return { groups: [{ blocks: pointBlocks(total, max) }], earned: total, max };
}

/** The layout for a saved grade: its total (corrected, T13), grouped by its task's criteria when it has exactly one task. */
export function gradePointBlocks(grade: RevisionGradingResult): PointBlockLayout | null {
  const criteria = grade.tasks?.length === 1 ? grade.tasks[0].criteriaChecklist : undefined;
  return pointBlockLayout(effectiveScore(grade), grade.maxScore, criteria);
}

/** What one block is worth: 1, 0,5 or 0. */
export function blockValue(block: PointBlock): number {
  return block === 'full' ? 1 : block === 'half' ? 0.5 : 0;
}
