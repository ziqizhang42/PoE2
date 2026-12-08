import { useMemo, type CSSProperties } from "react";

import type { Square, Variant } from "@poe2/rules";

import { LineTimeline } from "./line-timeline.tsx";
import {
  describeProgression,
  lastPly,
  pointAt,
  progression,
  type Progression,
} from "./progression.ts";
import { DEFAULT_TIMELINE_LOOK, type TimelineLook } from "./timeline-chart.ts";
import { TimelineFrame } from "./timeline-frame.tsx";
import { timelineScale } from "./timeline-scale.ts";

type LeadStripProps = {
  progression: Progression;
  /** Ply described by the selected-position marker and accessible label. */
  currentPly: number;
  /** Last ply drawn. Defaults to the selected ply for live or editable lines. */
  visibleThroughPly?: number;
  /** Last ply on the horizontal axis. Defaults to the move that fills the board. */
  axisFinalPly?: number;
  /** True only when the current position is the full-board result. */
  boardFull: boolean;
  look?: TimelineLook;
};

const MIN_BAR_PERCENT = 8;

/**
 * Lead sparkline: direction conveys the leader without color, while height is
 * on a round scale fitted to this game's peak. Its single image label avoids
 * dozens of announcements.
 */
export function LeadStrip({
  progression,
  currentPly,
  visibleThroughPly = currentPly,
  axisFinalPly = progression.capacity,
  boardFull,
  look = DEFAULT_TIMELINE_LOOK,
}: LeadStripProps) {
  const description = describeProgression(progression, currentPly, boardFull);
  const renderedFinalPly = Math.max(currentPly, visibleThroughPly, axisFinalPly);
  const scale = timelineScale(progression.peakHalfPoints);

  if (look.chart === "line") {
    return (
      <LineTimeline
        label={description}
        values={Array.from({ length: renderedFinalPly + 1 }, (_unused, ply) =>
          // Future plies are absent, not tied.
          ply > visibleThroughPly ? null : pointAt(progression, ply).marginHalfPoints,
        )}
        currentPly={currentPly}
        scale={scale}
        look={look}
      />
    );
  }

  return (
    <TimelineFrame label={description} look={look} scale={scale}>
      <div className="flex h-full gap-px">
        {Array.from({ length: renderedFinalPly + 1 }, (_unused, ply) => (
          <Segment
            key={ply}
            ply={ply}
            progression={progression}
            currentPly={currentPly}
            visibleThroughPly={visibleThroughPly}
            max={scale.maxHalfPoints}
          />
        ))}
      </div>
    </TimelineFrame>
  );
}

export function MoveLeadStrip({
  moves,
  variant,
  boardFull,
  look = DEFAULT_TIMELINE_LOOK,
}: {
  moves: readonly Square[];
  variant: Variant;
  boardFull: boolean;
  look?: TimelineLook;
}) {
  const derived = useMemo(() => progression(moves, variant), [moves, variant]);

  return (
    <LeadStrip
      progression={derived}
      currentPly={lastPly(derived)}
      boardFull={boardFull}
      look={look}
    />
  );
}

type SegmentProps = {
  ply: number;
  progression: Progression;
  currentPly: number;
  visibleThroughPly: number;
  /** The value drawn at the full height of either half. */
  max: number;
};

function Segment({ ply, progression, currentPly, visibleThroughPly, max }: SegmentProps) {
  // Future plies are absent, not tied.
  if (ply > visibleThroughPly) {
    return <span aria-hidden="true" className="min-w-0 flex-1" />;
  }

  const point = pointAt(progression, ply);
  const share = Math.min(1, Math.abs(point.marginHalfPoints) / max);
  const height = `${String(Math.max(MIN_BAR_PERCENT, share * 100))}%`;
  // Level after a whole-point handicap draws no bar on either side.
  const leadsAbove = point.leader === 1;
  const leadsBelow = point.leader === 2;

  return (
    <span aria-hidden="true" className="relative flex min-w-0 flex-1 flex-col">
      {ply === currentPly ? (
        <span className="absolute inset-y-[-4px] left-1/2 z-1 w-px -translate-x-1/2 bg-ink" />
      ) : null}

      <span className="flex h-1/2 items-end">
        {leadsAbove ? (
          <span
            className="lead-bar w-full rounded-t-[1px] bg-pen-1"
            style={{ "--lead-height": height } as CSSProperties}
          />
        ) : null}
      </span>
      <span className="flex h-1/2 items-start">
        {leadsBelow ? (
          <span
            className="lead-bar w-full rounded-b-[1px] bg-pen-2"
            style={{ "--lead-height": height } as CSSProperties}
          />
        ) : null}
      </span>
    </span>
  );
}
