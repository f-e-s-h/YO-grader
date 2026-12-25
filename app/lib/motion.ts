/**
 * Motion: the Appearance panel's setting and the timing of a score landing. Pure, so the timings are tested and the
 * extension's panel can follow the same numbers.
 *
 * - `full`: every motion. A new grade lands with the signature drop (blocks fall in by criterion, a sheen
 *   sweeps over them, the number pops); the ambient light drifts.
 * - `subtle`: blocks fade in quickly, lists fold, pages rise in. Nothing pops, the light stands still.
 * - `off`: nothing moves. Also what the system's Reduce motion setting gives, whatever is saved.
 */
import type { PointBlock, PointBlockLayout } from '@domain/pointBlocks';
import { blockValue } from '@domain/pointBlocks';

export type MotionLevel = 'full' | 'subtle' | 'off';
export const MOTION_LEVELS: readonly MotionLevel[] = ['full', 'subtle', 'off'];
export const DEFAULT_MOTION: MotionLevel = 'full';
export const MOTION_STORAGE_KEY = 'yo-grader.motion';

export function loadMotion(storage: Pick<Storage, 'getItem'> | undefined): MotionLevel {
  try {
    const saved = storage?.getItem(MOTION_STORAGE_KEY);
    return MOTION_LEVELS.includes(saved as MotionLevel) ? (saved as MotionLevel) : DEFAULT_MOTION;
  } catch {
    return DEFAULT_MOTION;
  }
}

export function saveMotion(storage: Pick<Storage, 'setItem'> | undefined, level: MotionLevel): void {
  try {
    storage?.setItem(MOTION_STORAGE_KEY, level);
  } catch {
    // Blocked storage: the choice lasts until the tab closes.
  }
}

/** The level that applies: the saved one, unless the system asks for reduced motion. */
export function effectiveMotion(saved: MotionLevel, systemReduce: boolean): MotionLevel {
  return systemReduce ? 'off' : saved;
}

/** How a score lands: `signature` for a grade that just arrived, `subtle` for opening any grade, or not at all. */
export type LandingMode = 'signature' | 'subtle' | 'none';

/** The landing to use when `wanted` is asked for at motion `level`. */
export function landingMode(wanted: 'signature' | 'subtle', level: MotionLevel): LandingMode {
  if (level === 'off') return 'none';
  return level === 'full' ? wanted : 'subtle';
}

export const LANDING_TIMING = {
  subtle: { perBlock: 32, perGroup: 0, duration: 220 },
  signature: { perBlock: 75, perGroup: 140, duration: 520 },
  /** The waiting wave: each block starts this much after the one before it. */
  waitStagger: 55,
  /** The number pops this long before the last block settles. */
  popLead: 120,
} as const;

export interface BlockTiming {
  block: PointBlock;
  /** Animation delay in ms; 0 for an empty block. */
  delay: number;
}

export interface LandingSchedule {
  /** One list per group of the layout, with each block's delay. */
  groups: BlockTiming[][];
  /** When each filled block is half in (ms), with what it adds to the shown number, in order. */
  steps: { at: number; value: number }[];
  /** When the last filled block has settled (ms); 0 when nothing animates. */
  end: number;
  /** When the number pops and the sheen starts (ms). */
  popAt: number;
}

/**
 * The delays of a landing. Filled blocks animate in reading order; empty ones stay put. A signature landing also
 * pauses between criteria, so each criterion reads as its own beat.
 */
export function landingSchedule(layout: PointBlockLayout, mode: LandingMode): LandingSchedule {
  const steps: LandingSchedule['steps'] = [];
  let end = 0;
  let n = 0;
  const timing = mode === 'none' ? undefined : LANDING_TIMING[mode];
  const groups = layout.groups.map((group, g) =>
    group.blocks.map((block) => {
      const value = blockValue(block);
      if (!timing || value === 0) return { block, delay: 0 };
      const delay = n * timing.perBlock + g * timing.perGroup;
      steps.push({ at: delay + timing.duration / 2, value });
      end = delay + timing.duration;
      n += 1;
      return { block, delay };
    })
  );
  return { groups, steps, end, popAt: Math.max(0, end - LANDING_TIMING.popLead) };
}

/** The same landing, started `ms` later (e.g. after the box it sits in has folded open). */
export function delaySchedule(schedule: LandingSchedule, ms: number): LandingSchedule {
  if (ms <= 0 || schedule.steps.length === 0) return schedule;
  return {
    groups: schedule.groups.map((g) => g.map((b) => (b.block === 'empty' ? b : { ...b, delay: b.delay + ms }))),
    steps: schedule.steps.map((s) => ({ ...s, at: s.at + ms })),
    end: schedule.end + ms,
    popAt: schedule.popAt + ms,
  };
}

/** The number shown `elapsed` ms into a landing: the sum of the blocks that are half in by then. */
export function shownValue(schedule: LandingSchedule, elapsed: number): number {
  return schedule.steps.reduce((sum, step) => (step.at <= elapsed ? sum + step.value : sum), 0);
}
