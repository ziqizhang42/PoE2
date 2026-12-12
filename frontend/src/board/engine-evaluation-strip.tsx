import type { Player } from "@poe2/rules";

import { describeEngineEvaluations, winChance, type EngineUnit } from "./engine-evaluation.ts";
import { LineTimeline } from "./line-timeline.tsx";
import { DEFAULT_TIMELINE_LOOK, type TimelineLook } from "./timeline-chart.ts";
import { TimelineBar, TimelineFrame } from "./timeline-frame.tsx";
import { depthOf, timelineScale, type TimelineScale } from "./timeline-scale.ts";

type EngineEvaluationStripProps = {
  /** Signed for Player 1, in `unit`, indexed by line ply. */
  evaluations: readonly (number | null)[];
  unit?: EngineUnit;
  /** Who the selected position's value is read for, in the strip's description. */
  viewer?: Player;
  currentPly: number;
  finalPly: number;
  /** Last ply on the horizontal axis. */
  axisFinalPly: number;
  look?: TimelineLook;
};

/**
 * Evaluation sparkline sharing the score strip's exact ply axis, on a round
 * scale fitted to the evaluations so far. Player 1's side is always on top,
 * whoever the values are read for, so the strip holds still from move to move.
 */
export function EngineEvaluationStrip({
  evaluations,
  unit = "halfPoints",
  viewer = 1,
  currentPly,
  finalPly,
  axisFinalPly,
  look = DEFAULT_TIMELINE_LOOK,
}: EngineEvaluationStripProps) {
  const renderedFinalPly = Math.max(finalPly, axisFinalPly);
  const drawn = Array.from({ length: renderedFinalPly + 1 }, (_unused, ply) =>
    ply <= finalPly ? (evaluations[ply] ?? null) : null,
  );
  const scale =
    unit === "winRate"
      ? WIN_RATE_SCALE
      : timelineScale(drawn.filter(isEvaluation), { withZero: look.chart === "bars" });
  const label = describeEngineEvaluations(evaluations, currentPly, finalPly, unit, viewer);

  if (look.chart === "line") {
    return (
      <LineTimeline
        label={label}
        values={drawn}
        currentPly={currentPly}
        scale={scale}
        look={look}
      />
    );
  }

  return (
    <TimelineFrame label={label} look={look} scale={scale}>
      <div className="flex h-full gap-px">
        {drawn.map((evaluation, ply) => (
          <span key={ply} aria-hidden="true" className="relative min-w-0 flex-1">
            {ply === currentPly ? (
              <span className="absolute -inset-y-2 left-1/2 z-1 w-px -translate-x-1/2 bg-ink" />
            ) : null}
            {evaluation === 0 ? (
              // An even position, which a bar of no height would not show.
              <span
                className="absolute h-0.5 w-full -translate-y-1/2 rounded-full bg-ink-3"
                style={{ top: `${String(depthOf(0, scale) * 100)}%` }}
              />
            ) : evaluation === null ? null : (
              <TimelineBar value={evaluation} scale={scale} />
            )}
          </span>
        ))}
      </div>
    </TimelineFrame>
  );
}

/**
 * Win rates always span the whole range, so a sure win sits at the edge. The
 * axis marks Player 1's chance, whoever the values are read for: from 100% at
 * the top, through an even 50%, to 0% at the bottom, each in the colour of
 * the side that leads there.
 */
const WIN_RATE_SCALE: TimelineScale = {
  low: -50,
  high: 50,
  ticks: [50, 25, 0, -25, -50],
  formatTick: (lead) => String(winChance(lead)),
};

function isEvaluation(value: number | null): value is number {
  return value !== null;
}
