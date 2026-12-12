import { useRef, type CSSProperties } from "react";

import { formatSquare, type Player, type Square } from "@poe2/rules";

import { HINT } from "../ui/classes.ts";
import { EngineEvaluationStrip } from "./engine-evaluation-strip.tsx";
import {
  engineEvaluationToneClass,
  engineEvaluationValueText,
  formatEngineValue,
  type EngineUnit,
} from "./engine-evaluation.ts";
import { formatHalfPoints } from "./half-points.ts";
import { HoveredPlyContext } from "./hovered-ply.ts";
import { LeadStrip } from "./lead-strip.tsx";
import { pointAt, type Progression } from "./progression.ts";
import { DEFAULT_TIMELINE_LOOK, plotSpan, type TimelineLook } from "./timeline-chart.ts";
import { useStripPointer } from "./use-strip-pointer.ts";

type ScrubberProps = {
  progression: Progression;
  /** The line's moves, so a position under the pointer can name the move that reached it. */
  moves: readonly Square[];
  ply: number;
  boardFull: boolean;
  /** Draw the finished score history even when an earlier ply is selected. */
  completeScoreTimeline?: boolean;
  /**
   * Last ply on the horizontal axis. Defaults to the last move when the whole
   * history is drawn, and otherwise to the move that fills the board.
   */
  axisFinalPly?: number;
  /** Engine evaluations by ply, normalized to Player 1, drawn in place of the score lead. */
  evaluations?: readonly (number | null)[] | null;
  /** What `evaluations` count: half points, or win rates as a lead over 50%. */
  evaluationUnit?: EngineUnit;
  /** Who the evaluation of the position after `ply` moves is read for; Player 1 when left out. */
  evaluationViewerAt?: (ply: number) => Player;
  onSeek: (ply: number) => void;
  look?: TimelineLook;
};

function readForPlayerOne(): Player {
  return 1;
}

/**
 * A strip of the line's positions under the board, to move through them. A
 * pointer names the position it rests on, and pressing or dragging moves
 * there; a native range input, laid over the strip but left to the keyboard and
 * assistive technology, keeps their familiar behavior.
 */
export function Scrubber({
  progression,
  moves,
  ply,
  boardFull,
  completeScoreTimeline = false,
  axisFinalPly,
  evaluations = null,
  evaluationUnit = "halfPoints",
  evaluationViewerAt = readForPlayerOne,
  onSeek,
  look = DEFAULT_TIMELINE_LOOK,
}: ScrubberProps) {
  const finalPly = moves.length;
  const axisEnd = Math.max(
    finalPly,
    axisFinalPly ?? (completeScoreTimeline ? finalPly : progression.capacity),
  );
  const input = useRef<HTMLInputElement>(null);
  const pointer = useStripPointer({
    columns: axisEnd + 1,
    finalPly,
    ply,
    onSeek,
    focusTarget: input,
  });
  const hovered = pointer.hoveredPly;

  return (
    <div>
      <div className="relative rounded-sm focus-within:outline-2 focus-within:outline-offset-4 focus-within:outline-pen-1">
        <HoveredPlyContext value={hovered}>
          {evaluations === null ? (
            <LeadStrip
              progression={progression}
              currentPly={ply}
              visibleThroughPly={completeScoreTimeline ? finalPly : ply}
              axisFinalPly={axisEnd}
              boardFull={boardFull && ply === finalPly}
              look={look}
            />
          ) : (
            <EngineEvaluationStrip
              evaluations={evaluations}
              unit={evaluationUnit}
              viewer={evaluationViewerAt(ply)}
              currentPly={ply}
              finalPly={finalPly}
              axisFinalPly={axisEnd}
              look={look}
            />
          )}
        </HoveredPlyContext>

        <input
          ref={input}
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
            evaluations === null
              ? leadValueText(progression, ply, finalPly)
              : engineEvaluationValueText(
                  evaluations,
                  ply,
                  finalPly,
                  evaluationUnit,
                  evaluationViewerAt(ply),
                )
          }
          className={`pointer-events-none absolute -top-1.5 -bottom-1.5 ${plotSpan(look)} opacity-0`}
        />

        <div
          aria-hidden="true"
          data-testid="strip-pointer"
          className={`absolute -top-1.5 -bottom-1.5 ${plotSpan(look)} cursor-ew-resize touch-pan-y select-none`}
          {...pointer.handlers}
        >
          {/* Spans the strip's drawing, inside its padding, so a column here is a ply there. */}
          <div ref={pointer.trackRef} className="pointer-events-none absolute inset-x-1 inset-y-0">
            {hovered === null ? null : (
              <PlyNote
                ply={hovered}
                move={moves[hovered - 1] ?? null}
                value={
                  evaluations === null
                    ? pointAt(progression, hovered).marginHalfPoints
                    : (evaluations[hovered] ?? null)
                }
                kind={evaluations === null ? "lead" : "evaluation"}
                unit={evaluationUnit}
                viewer={evaluationViewerAt(hovered)}
                left={((hovered + 0.5) / (axisEnd + 1)) * 100}
                marked={hovered !== ply}
              />
            )}
          </div>
        </div>
      </div>

      <p className={HINT}>
        <span className="num">
          move {ply} / {finalPly}
        </span>
      </p>
    </div>
  );
}

function leadValueText(progression: Progression, ply: number, finalPly: number): string {
  const point = pointAt(progression, ply);
  const leader = point.marginHalfPoints === 0 ? "level" : `Player ${String(point.leader)} ahead`;
  const margin =
    point.marginHalfPoints === 0 ? "" : ` by ${formatHalfPoints(point.marginHalfPoints)}`;
  return `Move ${String(ply)} of ${String(finalPly)}, ${leader}${margin}`;
}

/**
 * The position under the pointer: the move that reached it, in its player's
 * colour, and its value, above the strip so a finger dragging along it does not
 * hide it. A faint line down the strip marks the ply, unless the current
 * position's own marker already does.
 */
function PlyNote({
  ply,
  move,
  value,
  kind,
  unit,
  viewer,
  left,
  marked,
}: {
  readonly ply: number;
  readonly move: Square | null;
  readonly value: number | null;
  readonly kind: "lead" | "evaluation";
  readonly unit: EngineUnit;
  readonly viewer: Player;
  /** Where the ply sits across the strip, as a percentage. */
  readonly left: number;
  /** Whether to draw the ply's own line, which the current position does not need. */
  readonly marked: boolean;
}) {
  const at: CSSProperties = { left: `${String(left)}%` };

  return (
    <>
      {marked ? (
        <span
          className="absolute inset-y-1.5 w-px -translate-x-1/2 border-l border-dashed border-ink-3"
          style={at}
        />
      ) : null}
      <p
        data-testid="ply-note"
        className="absolute bottom-full z-10 mb-1 rounded-md border border-line bg-surface px-2 py-1 text-xs whitespace-nowrap shadow-lift"
        // Slides from the left edge to the right edge of the note as the ply
        // crosses the strip, so the note is never cut off at either end.
        style={{ ...at, transform: `translateX(-${String(left)}%)` }}
      >
        {move === null ? (
          <span className="text-ink-2">Start</span>
        ) : (
          <>
            <span className="text-ink-2">Move </span>
            <span className="num text-ink-2">{ply}</span>{" "}
            <span
              className={`font-medium ${ply % 2 === 1 ? "text-pen-1-text" : "text-pen-2-text"}`}
            >
              {formatSquare(move)}
            </span>
          </>
        )}
        <span className="text-ink-3"> · </span>
        <PlyValue value={value} kind={kind} unit={unit} viewer={viewer} />
      </p>
    </>
  );
}

function PlyValue({
  value,
  kind,
  unit,
  viewer,
}: {
  readonly value: number | null;
  readonly kind: "lead" | "evaluation";
  readonly unit: EngineUnit;
  readonly viewer: Player;
}) {
  if (value === null) {
    return <span className="text-ink-3">not analyzed yet</span>;
  }
  if (value === 0 && kind === "lead") {
    return <span className="text-ink-2">level</span>;
  }
  return (
    <span className={`num font-semibold ${engineEvaluationToneClass(value)}`}>
      {kind === "lead"
        ? formatEngineValue(value, "halfPoints")
        : formatEngineValue(value, unit, viewer)}
    </span>
  );
}
