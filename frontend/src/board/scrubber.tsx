import type { ReactNode } from "react";

import { HINT } from "../ui/classes.ts";
import { formatHalfPoints } from "./half-points.ts";
import { LeadStrip } from "./lead-strip.tsx";
import { pointAt, type Progression } from "./progression.ts";
import { DEFAULT_TIMELINE_LOOK, plotSpan, type TimelineLook } from "./timeline-chart.ts";

type ScrubberProps = {
  progression: Progression;
  ply: number;
  finalPly: number;
  boardFull: boolean;
  /** Draw the finished score history even when an earlier ply is selected. */
  completeScoreTimeline?: boolean;
  onSeek: (ply: number) => void;
  /** Replaces the score lead strip while retaining the same native range input. */
  timeline?: ReactNode;
  /** Accessible value for a replacement timeline. Defaults to the board-score standing. */
  positionValueText?: string;
  /**
   * How the score lead strip draws. A replacement timeline takes its own, which
   * must match, since the range input spans the plot this look lays out.
   */
  look?: TimelineLook;
};

/** Native range input over the lead strip, retaining keyboard and AT behavior. */
export function Scrubber({
  progression,
  ply,
  finalPly,
  boardFull,
  completeScoreTimeline = false,
  onSeek,
  timeline,
  positionValueText,
  look = DEFAULT_TIMELINE_LOOK,
}: ScrubberProps) {
  const point = pointAt(progression, ply);
  const leader = point.marginHalfPoints === 0 ? "level" : `Player ${String(point.leader)} ahead`;
  const margin =
    point.marginHalfPoints === 0 ? "" : ` by ${formatHalfPoints(point.marginHalfPoints)}`;

  return (
    <div>
      <div className="relative rounded-sm focus-within:outline-2 focus-within:outline-offset-4 focus-within:outline-pen-1">
        {timeline ?? (
          <LeadStrip
            progression={progression}
            currentPly={ply}
            visibleThroughPly={completeScoreTimeline ? finalPly : ply}
            boardFull={boardFull && ply === finalPly}
            look={look}
            {...(completeScoreTimeline ? { axisFinalPly: finalPly } : {})}
          />
        )}

        <input
          type="range"
          min={0}
          max={finalPly}
          step={1}
          value={ply}
          onChange={(event) => {
            onSeek(Number(event.target.value));
          }}
          aria-label="Position after ply"
          aria-valuetext={
            positionValueText ?? `Ply ${String(ply)} of ${String(finalPly)}, ${leader}${margin}`
          }
          className={`absolute -top-1.5 -bottom-1.5 ${plotSpan(look)} cursor-ew-resize opacity-0`}
        />
      </div>

      <p className={HINT}>
        <span className="num">
          ply {ply} / {finalPly}
        </span>
      </p>
    </div>
  );
}
