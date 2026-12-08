import { useId } from "react";

import { TimelineFrame } from "./timeline-frame.tsx";
import type { TimelineLook } from "./timeline-chart.ts";
import type { TimelineScale } from "./timeline-scale.ts";

type LineTimelineProps = {
  /** The strip's one accessible description. */
  label: string;
  /** Signed half-points per ply, positive for Player 1; `null` draws nothing for that ply. */
  values: readonly (number | null)[];
  currentPly: number;
  scale: TimelineScale;
  look: TimelineLook;
};

interface Point {
  readonly ply: number;
  readonly value: number;
  readonly x: number;
  readonly y: number;
}

/**
 * The same values as a bar strip, on the same axis: a point per ply, joined by a
 * line over a shaded area, blue above the middle where Player 1 leads and orange
 * below it. A ply without a value breaks the line. The selected ply always has
 * its dot; the others have one when the look asks for dots.
 */
export function LineTimeline({ label, values, currentPly, scale, look }: LineTimelineProps) {
  const gradientId = `timeline-${useId().replace(/[^\w-]/gu, "")}`;
  const count = Math.max(1, values.length);
  const xAt = (ply: number): number => ((ply + 0.5) / count) * 100;
  const runs = joinedRuns(values, xAt, scale.maxHalfPoints);
  const fill = `url(#${gradientId})`;

  return (
    <TimelineFrame label={label} look={look} scale={scale}>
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
                strokeWidth={2}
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
      {runs
        .flat()
        .filter((point) => look.dots || point.ply === currentPly)
        .map((point) => (
          <span
            key={point.ply}
            data-ply={point.ply}
            className={`absolute z-2 -translate-x-1/2 -translate-y-1/2 rounded-full ${
              point.value > 0 ? "bg-pen-1" : point.value < 0 ? "bg-pen-2" : "bg-ink-3"
            } ${point.ply === currentPly ? "size-2.5 ring-2 ring-surface" : "size-1.5"}`}
            style={{ left: `${String(point.x)}%`, top: `${String(point.y)}%` }}
          />
        ))}
    </TimelineFrame>
  );
}

/** Consecutive plies that have values, as runs of points to join. */
function joinedRuns(
  values: readonly (number | null)[],
  xAt: (ply: number) => number,
  max: number,
): (readonly [Point, ...Point[]])[] {
  const runs: [Point, ...Point[]][] = [];
  let run: [Point, ...Point[]] | null = null;

  values.forEach((value, ply) => {
    if (value === null) {
      run = null;
      return;
    }
    const share = Math.max(-1, Math.min(1, value / max));
    const point: Point = { ply, value, x: xAt(ply), y: 50 - share * 50 };
    if (run === null) {
      run = [point];
      runs.push(run);
    } else {
      run.push(point);
    }
  });

  return runs;
}
