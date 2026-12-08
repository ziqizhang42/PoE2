import { useId } from "react";

type LineTimelineProps = {
  /** The strip's one accessible description. */
  label: string;
  /** Signed half-points per ply, positive for Player 1; `null` draws nothing for that ply. */
  values: readonly (number | null)[];
  currentPly: number;
  /** The value drawn at the full height of either half. */
  peak: number;
};

/** Share of each half the peak reaches, leaving room for the points at the edges. */
const PEAK_REACH = 0.88;

interface Point {
  readonly ply: number;
  readonly value: number;
  readonly x: number;
  readonly y: number;
}

/**
 * The same values as a bar strip, on the same axis: a point per ply, joined by a
 * line over a shaded area, blue above the middle where Player 1 leads and orange
 * below it. A ply without a value breaks the line.
 */
export function LineTimeline({ label, values, currentPly, peak }: LineTimelineProps) {
  const gradientId = `timeline-${useId().replace(/[^\w-]/gu, "")}`;
  const count = Math.max(1, values.length);
  const xAt = (ply: number): number => ((ply + 0.5) / count) * 100;
  const runs = joinedRuns(values, xAt, Math.max(1, peak));
  const fill = `url(#${gradientId})`;

  return (
    <div role="img" aria-label={label} className="relative h-16 rounded-sm bg-sunken">
      <span aria-hidden="true" className="absolute inset-x-1 top-1/2 h-px bg-line" />
      <div aria-hidden="true" className="absolute inset-1">
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 size-full overflow-visible"
        >
          <defs>
            {/* Measured in the drawing's own units, so the colour turns exactly at
                the middle, even for a flat line. */}
            <linearGradient
              id={gradientId}
              gradientUnits="userSpaceOnUse"
              x1="0"
              y1="0"
              x2="0"
              y2="100"
            >
              <stop offset="0.5" style={{ stopColor: "var(--pen-1)" }} />
              <stop offset="0.5" style={{ stopColor: "var(--pen-2)" }} />
            </linearGradient>
          </defs>
          {runs.map((run) => {
            const first = run[0];
            const last = run.at(-1) ?? first;
            const line = run.map((point) => `${String(point.x)},${String(point.y)}`).join(" ");
            return (
              <g key={first.ply}>
                <polygon
                  points={`${String(first.x)},50 ${line} ${String(last.x)},50`}
                  fill={fill}
                  fillOpacity={0.16}
                />
                <polyline
                  points={line}
                  fill="none"
                  stroke={fill}
                  strokeWidth={1.75}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            );
          })}
        </svg>

        {/* Points and the marker are drawn outside the stretched drawing, so they stay round. */}
        <span
          className="absolute inset-y-[-4px] z-1 w-px -translate-x-1/2 bg-ink"
          style={{ left: `${String(xAt(currentPly))}%` }}
        />
        {runs.flat().map((point) => (
          <span
            key={point.ply}
            data-ply={point.ply}
            className={`absolute z-2 -translate-x-1/2 -translate-y-1/2 rounded-full ${
              point.value > 0 ? "bg-pen-1" : point.value < 0 ? "bg-pen-2" : "bg-ink-3"
            } ${point.ply === currentPly ? "size-2.5 ring-2 ring-surface" : "size-1.5"}`}
            style={{ left: `${String(point.x)}%`, top: `${String(point.y)}%` }}
          />
        ))}
      </div>
    </div>
  );
}

/** Consecutive plies that have values, as runs of points to join. */
function joinedRuns(
  values: readonly (number | null)[],
  xAt: (ply: number) => number,
  peak: number,
): (readonly [Point, ...Point[]])[] {
  const runs: [Point, ...Point[]][] = [];
  let run: [Point, ...Point[]] | null = null;

  values.forEach((value, ply) => {
    if (value === null) {
      run = null;
      return;
    }
    const share = Math.max(-1, Math.min(1, value / peak));
    const point: Point = { ply, value, x: xAt(ply), y: 50 - share * 50 * PEAK_REACH };
    if (run === null) {
      run = [point];
      runs.push(run);
    } else {
      run.push(point);
    }
  });

  return runs;
}
