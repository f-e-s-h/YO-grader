/**
 * Geometry for the hand-written SVG charts (the attempt sparkline and the Skills progress chart, T2 and T7). Pure,
 * so it is tested without a browser.
 */

export interface ChartBox {
  width: number;
  height: number;
  /** Space kept free inside the box on every side, so markers at the edges aren't cut off. */
  padding: number;
}

export interface XY {
  x: number;
  y: number;
}

/**
 * Places values evenly from left to right; y maps `min`…`max` to bottom…top. One value sits in the middle; values
 * outside the range are clamped to it.
 */
export function placeEvenly(values: number[], box: ChartBox, min = 0, max = 100): XY[] {
  const innerW = Math.max(0, box.width - 2 * box.padding);
  const innerH = Math.max(0, box.height - 2 * box.padding);
  const span = max - min || 1;
  return values.map((value, i) => {
    const clamped = Math.min(max, Math.max(min, value));
    const x = values.length === 1 ? box.width / 2 : box.padding + (innerW * i) / (values.length - 1);
    const y = box.padding + innerH * (1 - (clamped - min) / span);
    return { x: round(x), y: round(y) };
  });
}

/**
 * Places points by time: x is the date between the first and the last date, so a two-month gap looks like one.
 * Dates that can't be read count as evenly spaced. All dates equal: evenly spaced.
 */
export function placeByTime(points: { date: string; value: number }[], box: ChartBox, min = 0, max = 100): XY[] {
  const even = placeEvenly(
    points.map((p) => p.value),
    box,
    min,
    max
  );
  const times = points.map((p) => new Date(p.date).getTime());
  if (times.some((t) => !Number.isFinite(t))) return even;
  const first = Math.min(...times);
  const last = Math.max(...times);
  if (last === first) return even;
  const innerW = Math.max(0, box.width - 2 * box.padding);
  return even.map((xy, i) => ({ x: round(box.padding + (innerW * (times[i] - first)) / (last - first)), y: xy.y }));
}

/** An SVG path through the points ("M x y L x y …"), or "" for none. */
export function linePath(points: XY[]): string {
  return points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join(' ');
}

function round(n: number): number {
  return Math.round(n * 10) / 10;
}
