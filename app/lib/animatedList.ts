/**
 * Rows of a list that changes while you look at it (the practice queue, Recently graded): a new item folds open,
 * a gone item folds shut where it was, and the rest move up. Pure, so the merge is tested; the hook in
 * hooks/useAnimatedList.ts runs the timers.
 */

export type RowState = 'enter' | 'shown' | 'leave';

export interface AnimatedRow<T> {
  key: string;
  item: T;
  state: RowState;
  /** Position among the rows that stay (0 = first); a leaving row keeps the one it had. */
  index: number;
}

/** Rows for a first render: every item shown, nothing animates. */
export function initialRows<T>(items: readonly T[], keyOf: (item: T) => string): AnimatedRow<T>[] {
  return items.map((item, index) => ({ key: keyOf(item), item, state: 'shown', index }));
}

/**
 * The rows after `items` replace the current ones: items in their new order (new ones `enter`), with each item
 * that is gone kept as `leave` at its old place. Rows that were already leaving are dropped.
 */
export function mergeRows<T>(
  current: readonly AnimatedRow<T>[],
  items: readonly T[],
  keyOf: (item: T) => string
): AnimatedRow<T>[] {
  const present = new Set(current.filter((r) => r.state !== 'leave').map((r) => r.key));
  const next: AnimatedRow<T>[] = items.map((item, index) => {
    const key = keyOf(item);
    return { key, item, state: present.has(key) ? 'shown' : 'enter', index };
  });
  const keys = new Set(next.map((r) => r.key));
  current.forEach((row, position) => {
    if (row.state === 'leave' || keys.has(row.key)) return;
    next.splice(Math.min(position, next.length), 0, { ...row, state: 'leave' });
  });
  return next;
}

/** The rows once the entering ones have started to open. */
export function settleEntering<T>(rows: readonly AnimatedRow<T>[]): AnimatedRow<T>[] {
  return rows.map((r) => (r.state === 'enter' ? { ...r, state: 'shown' } : r));
}

/** The rows once the leaving ones have folded shut. */
export function dropLeaving<T>(rows: readonly AnimatedRow<T>[]): AnimatedRow<T>[] {
  return rows.filter((r) => r.state !== 'leave');
}
