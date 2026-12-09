import { LineTimeline } from "./line-timeline.tsx";
import { describeProgression, pointAt, type Progression } from "./progression.ts";
import { DEFAULT_TIMELINE_LOOK, type TimelineLook } from "./timeline-chart.ts";
import { TimelineBar, TimelineFrame } from "./timeline-frame.tsx";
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

/**
 * Lead sparkline: direction conveys the leader without color, while height is
 * on a round scale fitted to the leads drawn. Its single image label avoids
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
  const margins = Array.from({ length: renderedFinalPly + 1 }, (_unused, ply) =>
    // Future plies are absent, not tied.
    ply > visibleThroughPly ? null : pointAt(progression, ply).marginHalfPoints,
  );
  const scale = timelineScale(margins.filter(isMargin), { withZero: look.chart === "bars" });

  if (look.chart === "line") {
    return (
      <LineTimeline
        label={description}
        values={margins}
        currentPly={currentPly}
        scale={scale}
        look={look}
      />
    );
  }

  return (
    <TimelineFrame label={description} look={look} scale={scale}>
      <div className="flex h-full gap-px">
        {margins.map((margin, ply) => (
          <span key={ply} aria-hidden="true" className="relative min-w-0 flex-1">
            {ply === currentPly ? (
              <span className="absolute -inset-y-2 left-1/2 z-1 w-px -translate-x-1/2 bg-ink" />
            ) : null}
            {margin === null ? null : <TimelineBar value={margin} scale={scale} />}
          </span>
        ))}
      </div>
    </TimelineFrame>
  );
}

function isMargin(margin: number | null): margin is number {
  return margin !== null;
}
