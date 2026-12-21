/**
 * How a grade's point blocks arrive in the panel, the same way as in the YO Grader app: a new grade lands block by
 * block, criterion by criterion (signature); a grade shown again fills quickly (subtle); with motion off it is
 * simply there. Pure, so it is node-tested.
 */
import { blockValue, type PointBlock, type PointBlockLayout } from '@domain/pointBlocks';

/** The motion setting (Options), as in the app's Setup page. */
export type MotionLevel = 'full' | 'subtle' | 'off';
export const MOTION_LEVELS: readonly MotionLevel[] = ['full', 'subtle', 'off'];

export type LandingMode = 'signature' | 'subtle' | 'none';

export const LANDING_TIMING = {
  subtle: { perBlock: 32, perGroup: 0, duration: 220 },
  signature: { perBlock: 75, perGroup: 140, duration: 520 },
  /** The waiting wave: each block starts this much after the one before it. */
  waitStagger: 55,
  /** The score pops this long before the last block settles. */
  popLead: 120,
} as const;

/** What a landing becomes under a motion level: full keeps the wish, subtle is always subtle, off is none. */
export function landingMode(wanted: LandingMode, level: MotionLevel): LandingMode {
  if (level === 'off' || wanted === 'none') return 'none';
  return level === 'subtle' ? 'subtle' : wanted;
}

/** The motion level in effect: the system's Reduce motion setting turns it off. Unknown values give full. */
export function effectiveMotion(saved: unknown, systemReduce: boolean): MotionLevel {
  if (systemReduce) return 'off';
  return MOTION_LEVELS.includes(saved as MotionLevel) ? (saved as MotionLevel) : 'full';
}

export interface Landing {
  /** One list per group of the layout: each block with its animation delay (ms; 0 for an empty block). */
  groups: { block: PointBlock; delay: number }[][];
  /** When the last filled block has settled (ms); 0 when nothing animates. */
  end: number;
  /** When the score pops and the sheen crosses the blocks (ms). */
  popAt: number;
}

/** Filled blocks animate in reading order; empty ones stay put. A signature landing pauses between criteria. */
export function landing(layout: PointBlockLayout, mode: LandingMode): Landing {
  const timing = mode === 'none' ? undefined : LANDING_TIMING[mode];
  let n = 0;
  let end = 0;
  const groups = layout.groups.map((group, g) =>
    group.blocks.map((block) => {
      if (!timing || blockValue(block) === 0) return { block, delay: 0 };
      const delay = n * timing.perBlock + g * timing.perGroup;
      end = delay + timing.duration;
      n += 1;
      return { block, delay };
    })
  );
  return { groups, end, popAt: Math.max(0, end - LANDING_TIMING.popLead) };
}
