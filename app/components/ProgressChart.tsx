import { ProgressPoint, Subject } from '@contract/types';
import { linePath, placeByTime } from '../lib/chartGeometry';
import { useI18n } from '../i18n/I18nProvider';
import { routeHash } from '../router';

const WIDTH = 320;
const HEIGHT = 140;
/** Room for the y-axis labels on the left and the dates below. */
const AXIS_LEFT = 30;
const AXIS_BOTTOM = 18;
const PAD = 8;
const GRID = [0, 50, 100];

interface ProgressChartProps {
  subject: Subject;
  points: ProgressPoint[];
}

/**
 * T7: one subject's results over time, drawn by hand in SVG (no chart library). Dots are each grade's result and
 * link to it; the line is the rolling average. One series per chart, so colour carries no identity: the legend
 * names the two marks by shape.
 */
export function ProgressChart({ subject, points }: ProgressChartProps) {
  const { t } = useI18n();
  const p = t.skills.progress;
  const subjectName = t.subjects[subject];
  const shortDate = (iso: string) => new Date(iso).toLocaleDateString(t.locale, { day: 'numeric', month: 'numeric' });
  // @domain/progress rounds to 0.1; the labels show whole percentages.
  const whole = (percent: number) => Math.round(percent);

  // The plot area, inside the axes.
  const plot = { width: WIDTH - AXIS_LEFT, height: HEIGHT - AXIS_BOTTOM, padding: PAD };
  const yOf = (percent: number) => PAD + (plot.height - 2 * PAD) * (1 - percent / 100);
  const dots = placeByTime(
    points.map((pt) => ({ date: pt.date, value: pt.percentage })),
    plot
  ).map((xy) => ({ x: xy.x + AXIS_LEFT, y: xy.y }));
  const average = placeByTime(
    points.map((pt) => ({ date: pt.date, value: pt.rollingAverage })),
    plot
  ).map((xy) => ({ x: xy.x + AXIS_LEFT, y: xy.y }));
  const last = points[points.length - 1];

  return (
    <figure className="bg-white border border-zinc-200 rounded-xl p-4 shadow-xs">
      <figcaption className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-semibold text-zinc-900">{subjectName}</span>
        {last && (
          <span className="text-xs font-semibold text-zinc-700 tabular-nums">
            {p.latest(whole(last.rollingAverage))}
          </span>
        )}
      </figcaption>

      {points.length === 0 ? (
        <p className="mt-3 text-xs text-zinc-500">{p.noData}</p>
      ) : (
        <svg
          role="img"
          aria-label={p.chartLabel(subjectName, points.length, whole(last.rollingAverage))}
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="mt-2 w-full h-auto overflow-visible"
        >
          {GRID.map((g) => (
            <g key={g}>
              <line
                x1={AXIS_LEFT}
                x2={WIDTH}
                y1={yOf(g)}
                y2={yOf(g)}
                className={g === 0 ? 'stroke-zinc-300' : 'stroke-zinc-100'}
                strokeWidth={1}
              />
              <text
                x={AXIS_LEFT - 6}
                y={yOf(g)}
                textAnchor="end"
                dominantBaseline="middle"
                className="fill-zinc-500 text-[10px] tabular-nums"
              >
                {g} %
              </text>
            </g>
          ))}

          <text x={AXIS_LEFT + PAD} y={HEIGHT - 4} className="fill-zinc-500 text-[10px]">
            {shortDate(points[0].date)}
          </text>
          {points.length > 1 && (
            <text x={WIDTH - PAD} y={HEIGHT - 4} textAnchor="end" className="fill-zinc-500 text-[10px]">
              {shortDate(last.date)}
            </text>
          )}

          {points.length > 1 && (
            <path
              d={linePath(average)}
              fill="none"
              className="stroke-indigo-600"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}

          {points.map((pt, i) => {
            const title = p.pointTitle(shortDate(pt.date), whole(pt.percentage), whole(pt.rollingAverage));
            const dot = (
              <g className="group">
                {/* A larger invisible hit target than the 3.5 px dot. */}
                <circle cx={dots[i].x} cy={dots[i].y} r={9} fill="transparent" />
                <circle
                  cx={dots[i].x}
                  cy={dots[i].y}
                  r={3.5}
                  className="fill-indigo-300 stroke-white group-hover:fill-indigo-500"
                  strokeWidth={2}
                />
                <title>{title}</title>
              </g>
            );
            return pt.revisionId ? (
              <a key={i} href={routeHash({ page: 'grade', id: pt.revisionId })} aria-label={title}>
                {dot}
              </a>
            ) : (
              <g key={i}>{dot}</g>
            );
          })}
        </svg>
      )}

      {points.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-4 text-[11px] text-zinc-600" aria-hidden="true">
          <span className="inline-flex items-center gap-1.5">
            <svg width="10" height="10" viewBox="0 0 10 10">
              <circle cx="5" cy="5" r="3.5" className="fill-indigo-300" />
            </svg>
            {p.result}
          </span>
          {points.length > 1 && (
            <span className="inline-flex items-center gap-1.5">
              <svg width="16" height="10" viewBox="0 0 16 10">
                <line
                  x1="1"
                  x2="15"
                  y1="5"
                  y2="5"
                  className="stroke-indigo-600"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
              {p.average}
            </span>
          )}
        </div>
      )}
    </figure>
  );
}
