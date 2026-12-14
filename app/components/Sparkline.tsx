import { linePath, placeEvenly } from '../lib/chartGeometry';

interface SparklineProps {
  /** Values 0–100, oldest first. */
  values: number[];
  /** A tooltip per value (native SVG <title>). */
  titles: string[];
  /** Read by screen readers instead of the drawing. */
  label: string;
  width?: number;
  height?: number;
}

/** A small hand-drawn line of values (T2 attempt history). The last point, the current one, is emphasized. */
export function Sparkline({ values, titles, label, width = 96, height = 28 }: SparklineProps) {
  const box = { width, height, padding: 4 };
  const points = placeEvenly(values, box);
  const last = points.length - 1;
  return (
    <svg
      role="img"
      aria-label={label}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="overflow-visible shrink-0"
    >
      <line
        x1={box.padding}
        x2={width - box.padding}
        y1={height - box.padding}
        y2={height - box.padding}
        className="stroke-zinc-200"
        strokeWidth={1}
      />
      <path d={linePath(points)} fill="none" className="stroke-indigo-500" strokeWidth={2} strokeLinejoin="round" />
      {points.map((p, i) => (
        <circle
          key={i}
          cx={p.x}
          cy={p.y}
          r={i === last ? 4 : 3}
          className={i === last ? 'fill-indigo-600 stroke-white' : 'fill-white stroke-indigo-500'}
          strokeWidth={i === last ? 2 : 1.5}
        >
          <title>{titles[i]}</title>
        </circle>
      ))}
    </svg>
  );
}
