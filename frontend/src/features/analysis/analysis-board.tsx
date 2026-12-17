import { useMemo } from "react";

import {
  cellCount,
  formatSquare,
  isGameOver,
  sideToMove,
  squareIndex,
  variantBase,
  type Game,
  type Player,
  type Square,
} from "@poe2/rules";

import { BoardFrame } from "../../board/board-frame.tsx";
import { formatGain, formatPoints } from "../../board/half-points.ts";
import { candidateRankAt, type CandidatePlacementGroup } from "../../board/engine-candidate.ts";
import { EngineCandidateMarks } from "../../board/engine-candidate-marks.tsx";
import {
  boardRuns,
  centreSquare,
  filesOf,
  gainsForSideToMove,
  gridColumns,
  gridRows,
  pieceAt,
  playingBoardWidth,
  ranksOf,
  sameSquare,
  topRunMarks,
} from "../../board/board-model.ts";
import { Counter } from "../../board/counter.tsx";
import { RunBands, RunMarks } from "../../board/run-bands.tsx";
import { useBoardFocus } from "../../board/use-board-focus.ts";
import { useBoardMarks } from "../board-marks/board-marks-context.ts";
import { useDisplaySettings } from "../display-settings/display-settings-context.ts";

const NO_GAINS: ReadonlyMap<number, number> = new Map();
const NO_MARKS: readonly never[] = [];

export function AnalysisBoard({
  game,
  candidateGroups,
  selectedRank,
  onPlay,
  viewer = 1,
}: {
  readonly game: Game;
  readonly candidateGroups: readonly CandidatePlacementGroup[];
  readonly selectedRank: number;
  readonly onPlay: (square: Square) => void;
  /** Whose side the candidates' evaluations are written for. */
  readonly viewer?: Player;
}) {
  const player = sideToMove(game);
  const finished = isGameOver(game);
  const size = game.variant.boardSize;
  const lastMove = game.moves.at(-1) ?? null;
  const focus = useBoardFocus(lastMove ?? centreSquare(size), size);
  const marks = useBoardMarks().chosen;
  const { candidateMarks, candidateEvaluations, largeBoard, showAllGains } =
    useDisplaySettings().settings;
  const base = variantBase(game.variant);
  const { runs, singletons } = useMemo(() => boardRuns(game.board, base), [game.board, base]);
  const runMarks = useMemo(
    () => (marks.runValues ? topRunMarks(runs, size) : NO_MARKS),
    [marks.runValues, runs, size],
  );
  const gains = useMemo(
    () =>
      marks.squareGains && !finished ? gainsForSideToMove(game.board, game.moves, base) : NO_GAINS,
    [base, finished, game.board, game.moves, marks.squareGains],
  );

  return (
    <BoardFrame
      size={size}
      labelled
      sizeClass={playingBoardWidth(largeBoard)}
      overlay={
        <>
          <RunBands runs={runs} size={size} />
          <RunMarks marks={runMarks} size={size} />
          <EngineCandidateMarks
            size={size}
            groups={candidateGroups}
            selectedRank={selectedRank}
            rootPlayer={player}
            marks={candidateMarks}
            evaluations={candidateEvaluations}
            viewer={viewer}
          />
        </>
      }
    >
      <div
        role="grid"
        aria-label={`Analysis board, ${String(size)} by ${String(size)}. ${String(game.moves.length)} of ${String(cellCount(size))} squares played.${
          finished ? " The board is full." : ` Player ${String(player)} to move.`
        }`}
        aria-readonly={finished}
        ref={focus.gridRef}
        onKeyDown={focus.onKeyDown}
        onFocus={focus.onFocus}
        className="absolute inset-[5px] grid"
        style={gridRows(size)}
      >
        {ranksOf(size).map((row) => (
          <div key={row} role="row" className="grid" style={gridColumns(size)}>
            {filesOf(size).map((col) => {
              const square = { row, col };
              const notation = formatSquare(square);
              const piece = pieceAt(game.board, square);
              const playable = !finished && piece === null;
              const isLastMove = lastMove !== null && sameSquare(lastMove, square);
              const candidateRank = candidateRankAt(candidateGroups, square);
              const index = squareIndex(square, size);
              const gain = gains.get(index);
              // A ghost piece is laid over the square's gain.
              const gainShown =
                gain !== undefined && !(candidateMarks === "ghost" && candidateRank !== null);

              return (
                <button
                  key={notation}
                  type="button"
                  role="gridcell"
                  data-square={notation}
                  tabIndex={focus.isAnchor(square) ? 0 : -1}
                  aria-disabled={!playable}
                  aria-label={squareLabel({
                    notation,
                    piece,
                    player,
                    isLastMove,
                    candidateRank,
                    candidateSelected: candidateRank === selectedRank,
                    ...(gain === undefined ? {} : { gain }),
                  })}
                  onClick={(event) => {
                    if (playable) {
                      onPlay(square);
                      // A pointer player can immediately use the page-level
                      // history arrows; keyboard activation keeps grid focus.
                      if (event.detail > 0) {
                        event.currentTarget.blur();
                      }
                    }
                  }}
                  className={`group/square relative flex min-h-0 min-w-0 items-center justify-center ${
                    playable ? "cursor-pointer" : "cursor-default"
                  } focus-visible:z-10`}
                >
                  <span
                    aria-hidden="true"
                    className={`absolute inset-[2px] rounded-sm transition-colors ${
                      piece === null
                        ? playable
                          ? "bg-tile hover:bg-pen-1-soft"
                          : "bg-tile"
                        : "bg-tile-hi"
                    }`}
                  />
                  {piece === null ? null : (
                    <Counter
                      player={piece}
                      isSingleton={singletons.has(index)}
                      isLastMove={isLastMove}
                    />
                  )}
                  {piece === null && gainShown ? (
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none num relative z-3 text-sm ${showAllGains ? "" : "opacity-0 group-hover/square:opacity-100 group-focus-visible/square:opacity-100"} ${
                        gain === 1 ? "font-normal text-ink-3" : "font-semibold text-ink-2"
                      }`}
                    >
                      {formatGain(gain)}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </BoardFrame>
  );
}

function squareLabel({
  notation,
  piece,
  player,
  isLastMove,
  candidateRank,
  candidateSelected,
  gain,
}: {
  readonly notation: string;
  readonly piece: 1 | 2 | null;
  readonly player: 1 | 2;
  readonly isLastMove: boolean;
  readonly candidateRank: number | null;
  readonly candidateSelected: boolean;
  readonly gain?: number;
}): string {
  if (piece !== null) {
    return `${notation}, Player ${String(piece)}${isLastMove ? ", last move" : ""}`;
  }

  const parts = [`${notation}, empty`, `play for Player ${String(player)}`];
  if (gain !== undefined) {
    parts.push(
      `worth ${gain < 0 ? "minus " : ""}${formatPoints(gain)} ${gain === 1 ? "point" : "points"}`,
    );
  }
  if (candidateRank !== null) {
    parts.push(`engine candidate rank ${String(candidateRank)}`);
    if (candidateSelected) {
      parts.push("selected candidate");
    }
  }
  return parts.join(", ");
}
