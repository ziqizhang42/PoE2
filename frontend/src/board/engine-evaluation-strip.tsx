import type { CSSProperties } from "react";

import { describeEngineEvaluations } from "./engine-evaluation.ts";
import { LineTimeline } from "./line-timeline.tsx";
import { DEFAULT_TIMELINE_LOOK, type TimelineLook } from "./timeline-chart.ts";
import { TimelineFrame } from "./timeline-frame.tsx";
import { timelineScale } from "./timeline-scale.ts";

type EngineEvaluationStripProps = {
  /** Signed half-points normalized to Player 1, indexed by line ply. */
  evaluations: readonly (number | null)[];
  currentPly: number;
  finalPly: number;
  /** Last ply on the horizontal axis. */
  axisFinalPly: number;
  look?: TimelineLook;
};

const MIN_BAR_PERCENT = 8;

/** Evaluation sparkline sharing the score strip's exact ply axis. */
export function EngineEvaluationStrip({
  evaluations,
  currentPly,
  finalPly,
  axisFinalPly,
  look = DEFAULT_TIMELINE_LOOK,
}: EngineEvaluationStripProps) {
  const available = evaluations.slice(0, finalPly + 1).filter(isEvaluation);
  const scale = timelineScale(Math.max(0, ...available.map((evaluation) => Math.abs(evaluation))));
  const renderedFinalPly = Math.max(finalPly, axisFinalPly);
  const label = describeEngineEvaluations(evaluations, currentPly, finalPly);

  if (look.chart === "line") {
    return (
      <LineTimeline
        label={label}
        values={Array.from({ length: renderedFinalPly + 1 }, (_unused, ply) =>
          ply <= finalPly ? (evaluations[ply] ?? null) : null,
        )}
        currentPly={currentPly}
        scale={scale}
        look={look}
      />
    );
  }

  return (
    <TimelineFrame label={label} look={look} scale={scale}>
      <div className="flex h-full gap-px">
        {Array.from({ length: renderedFinalPly + 1 }, (_unused, ply) => (
          <EvaluationSegment
            key={ply}
            evaluation={ply <= finalPly ? (evaluations[ply] ?? null) : null}
            selected={ply === currentPly}
            max={scale.maxHalfPoints}
          />
        ))}
      </div>
    </TimelineFrame>
  );
}

function isEvaluation(value: number | null): value is number {
  return value !== null;
}

function EvaluationSegment({
  evaluation,
  selected,
  max,
}: {
  evaluation: number | null;
  selected: boolean;
  /** The value drawn at the full height of either half. */
  max: number;
}) {
  const share = evaluation === null ? 0 : Math.min(1, Math.abs(evaluation) / max);
  const height = `${String(Math.max(MIN_BAR_PERCENT, share * 100))}%`;

  return (
    <span aria-hidden="true" className="relative flex min-w-0 flex-1 flex-col">
      {selected ? (
        <span className="absolute inset-y-[-4px] left-1/2 z-1 w-px -translate-x-1/2 bg-ink" />
      ) : null}

      {evaluation === 0 ? (
        <span className="absolute top-1/2 h-0.5 w-full -translate-y-1/2 rounded-full bg-ink-3" />
      ) : null}
      <span className="flex h-1/2 items-end">
        {evaluation !== null && evaluation > 0 ? (
          <span
            className="lead-bar w-full rounded-t-[1px] bg-pen-1"
            style={{ "--lead-height": height } as CSSProperties}
          />
        ) : null}
      </span>
      <span className="flex h-1/2 items-start">
        {evaluation !== null && evaluation < 0 ? (
          <span
            className="lead-bar w-full rounded-b-[1px] bg-pen-2"
            style={{ "--lead-height": height } as CSSProperties}
          />
        ) : null}
      </span>
    </span>
  );
}
