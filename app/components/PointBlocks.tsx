import { useEffect, useMemo, useState } from 'react';
import { formatPoints } from '@domain/grades';
import type { PointBlockLayout } from '@domain/pointBlocks';
import { useMotion } from '../hooks/useMotion';
import { delaySchedule, LandingMode, LandingSchedule, landingMode, landingSchedule, shownValue } from '../lib/motion';

export type BlockSize = 'sm' | 'md' | 'lg';

const ROW_CLASS: Record<BlockSize, string> = { sm: 'pb-row pb-row-sm', md: 'pb-row', lg: 'pb-row pb-row-lg' };
const BLOCK_CLASS = { full: 'pb pb-full', half: 'pb pb-half', empty: 'pb' } as const;

interface PointBlocksProps {
  layout: PointBlockLayout;
  size?: BlockSize;
  /** A landing from `useLanding`; without one the blocks are drawn as they are. */
  landing?: Landing;
  className?: string;
}

/**
 * A score as one square per point, grouped by HVP criterion (`@domain/pointBlocks`). Decorative: the score is
 * always also written out as text next to it, so the blocks are hidden from screen readers.
 */
export function PointBlocks({ layout, size = 'md', landing, className = '' }: PointBlocksProps) {
  const schedule = landing?.schedule ?? landingSchedule(layout, 'none');
  const mode = landing?.mode ?? 'none';
  const landClass = mode === 'none' ? '' : ` pb-land-${mode}`;
  return (
    <span className={`${ROW_CLASS[size]} ${className}`} aria-hidden="true">
      {schedule.groups.map((group, g) => (
        <span key={g} className="pb-group">
          {group.map((b, i) => (
            <span
              key={i}
              className={BLOCK_CLASS[b.block] + (b.block !== 'empty' ? landClass : '')}
              style={b.delay ? { animationDelay: `${b.delay}ms` } : undefined}
            />
          ))}
        </span>
      ))}
      {mode === 'signature' && schedule.end > 0 && (
        <span className="pb-sheen" style={{ animationDelay: `${schedule.popAt}ms` }} />
      )}
    </span>
  );
}

export interface Landing {
  mode: LandingMode;
  schedule: LandingSchedule;
  /** The number to show right now: counts up with the blocks, then stays at the total. */
  shown: number;
}

/**
 * Runs a score landing from the moment the component mounts (key the component to replay it). `wanted` is
 * `signature` for a grade that just arrived and `subtle` for opening any grade; the motion setting can tone it
 * down or turn it off.
 */
export function useLanding(
  layout: PointBlockLayout | null,
  total: number,
  wanted: 'signature' | 'subtle',
  startAfterMs = 0
): Landing {
  const { level } = useMotion();
  // The level at mount decides: changing the setting halfway doesn't restart a landing.
  const [mode] = useState<LandingMode>(() => (layout ? landingMode(wanted, level) : 'none'));
  const schedule = useMemo(
    () => delaySchedule(landingSchedule(layout ?? { groups: [], earned: total, max: total }, mode), startAfterMs),
    [layout, mode, total, startAfterMs]
  );
  const animated = schedule.steps.length > 0;
  const [shown, setShown] = useState(animated ? 0 : total);

  useEffect(() => {
    if (!animated) {
      setShown(total);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const step = (now: number) => {
      const elapsed = now - start;
      setShown(elapsed >= schedule.end ? total : shownValue(schedule, elapsed));
      if (elapsed < schedule.end) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [animated, schedule, total]);

  return { mode, schedule, shown };
}

interface ScoreNumberProps {
  landing: Landing;
  total: number;
  max: number;
  /** Classes for the big number and for the " / 15 p" after it. */
  numberClass: string;
  maxClass: string;
}

/** "12 / 15 p": the number counts up with the blocks; screen readers get the final score once. */
export function ScoreNumber({ landing, total, max, numberClass, maxClass }: ScoreNumberProps) {
  const pop = landing.mode === 'signature' && landing.schedule.end > 0;
  return (
    <span className="whitespace-nowrap tabular">
      <span
        aria-hidden="true"
        className={`${numberClass}${pop ? ' score-pop' : ''}`}
        style={pop ? { animationDelay: `${landing.schedule.popAt}ms` } : undefined}
      >
        {formatPoints(landing.shown)}
      </span>
      <span aria-hidden="true" className={maxClass}>
        {' '}
        / {formatPoints(max)} p
      </span>
      <span className="sr-only">
        {formatPoints(total)} / {formatPoints(max)} p
      </span>
    </span>
  );
}
