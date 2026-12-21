import { useEffect, useRef, useState } from 'react';
import { AnimatedRow, dropLeaving, initialRows, mergeRows, settleEntering } from '../lib/animatedList';
import { useMotion } from './useMotion';

/** How long a row takes to fold shut (index.css `.fold`), plus a little. */
const LEAVE_MS = 450;

/**
 * The rows to draw for a list that changes while you look: new items fold open, gone ones fold shut (see
 * lib/animatedList.ts). With motion off the rows simply follow the items. `items` should be memoized.
 */
export function useAnimatedList<T>(items: readonly T[], keyOf: (item: NoInfer<T>) => string): AnimatedRow<T>[] {
  const { level } = useMotion();
  const [rows, setRows] = useState(() => initialRows(items, keyOf));
  const first = useRef(true);
  const keyRef = useRef(keyOf);
  keyRef.current = keyOf;

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (level === 'off') {
      setRows(initialRows(items, keyRef.current));
      return;
    }
    setRows((current) => mergeRows(current, items, keyRef.current));
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setRows(settleEntering));
    });
    const timer = window.setTimeout(() => setRows(dropLeaving), LEAVE_MS);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      // A newer change arrives before this one settled: let it start from settled rows.
      setRows((current) => dropLeaving(settleEntering(current)));
    };
  }, [items, level]);

  return rows;
}

/**
 * `value`, but changes reach the page `delayMs` later (0: at once). The home page holds the queue back while a
 * new grade lands, so the queue moves after the score has settled.
 */
export function useDelayedValue<T>(value: T, delayMs: number): T {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (delayMs <= 0) {
      setShown(value);
      return;
    }
    const timer = window.setTimeout(() => setShown(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return shown;
}
