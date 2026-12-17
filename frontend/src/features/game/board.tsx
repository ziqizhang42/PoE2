import { useMemo } from "react";

import type { GameOutcomeReason, GameSnapshot } from "@poe2/protocol";
import {
  cellCount,
  formatSquare,
  squareIndex,
  variantBase,
  type Game,
  type Player,
  type Square,
} from "@poe2/rules";

import { BoardFrame } from "../../board/board-frame.tsx";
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
import { formatGain, formatPoints } from "../../board/half-points.ts";
import { RunBands, RunMarks } from "../../board/run-bands.tsx";
import { useBoardFocus } from "../../board/use-board-focus.ts";
import { useBoardMarks } from "../board-marks/board-marks-context.ts";
import { useDisplaySettings } from "../display-settings/display-settings-context.ts";
import { marksFor } from "../board-marks/board-marks.ts";
import type { MoveGate } from "./game-state.ts";

/**
 * What the board reads from a game: a live snapshot from the server, or a game
 * against the bot kept in this browser.
 */
export interface PlayedGame {
  readonly variant: Game["variant"];
  readonly board: Game["board"];
  readonly moves: readonly Square[];
  /** Rated games suppress optional board aids. */
  readonly rated: boolean;
  readonly status: GameSnapshot["status"];
  readonly sideToMove: Player | null;
  readonly outcome: { readonly reason: GameOutcomeReason } | null;
}

type BoardProps = {
  game: PlayedGame;
  /**
   * An earlier position of this game to draw in place of the live one. It is
   * rebuilt from the authoritative moves and is never playable.
   */
  earlier?: Game | null;
  seat: Player;
  gate: MoveGate;
  pendingSquare: Square | null;
  onPlay: (square: Square) => void;
};

const NO_GAINS: ReadonlyMap<number, number> = new Map();
const NO_MARKS: readonly never[] = [];

/** Interactive board grid with roving focus and non-authoritative pending outlines. */
export function Board({ game, earlier = null, seat, gate, pendingSquare, onPlay }: BoardProps) {
  const live = earlier === null;
  const board = earlier?.board ?? game.board;
  const moves = earlier?.moves ?? game.moves;
  const size = game.variant.boardSize;
  const lastMove = moves.at(-1) ?? null;
  const focus = useBoardFocus(lastMove ?? centreSquare(size), size);

  const base = variantBase(game.variant);
  const { runs, singletons } = useMemo(() => boardRuns(board, base), [board, base]);

  // Rated games suppress optional board aids for every player.
  const drawn = marksFor(useBoardMarks().chosen, game.rated);
  const marks = useMemo(
    () => (drawn.runValues ? topRunMarks(runs, size) : NO_MARKS),
    [drawn.runValues, runs, size],
  );

  // Keep gains visible during a transient disconnect on the viewer's turn.
  const yourTurn = live && game.status === "active" && game.sideToMove === seat;
  const gains = useMemo(
    () => (yourTurn && drawn.squareGains ? gainsForSideToMove(board, moves, base) : NO_GAINS),
    [yourTurn, drawn.squareGains, board, moves, base],
  );
  const canPlay = live && gate.allowed;
  const { largeBoard, showAllGains } = useDisplaySettings().settings;

  return (
    <BoardFrame
      size={size}
      labelled
      sizeClass={playingBoardWidth(largeBoard)}
      overlay={
        <>
          <RunBands runs={runs} size={size} />
          <RunMarks marks={marks} size={size} />
        </>
      }
    >
      <div
        role="grid"
        aria-label={`Game board, ${String(size)} by ${String(size)}. ${String(moves.length)} of ${String(cellCount(size))} squares played${
          live ? "" : `, an earlier position: ${String(game.moves.length)} are played now`
        }.`}
        aria-readonly={!canPlay}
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
              const piece = pieceAt(board, square);
              const index = squareIndex(square, size);
              // Authoritative occupancy supersedes an outstanding local outline.
              const isPending =
                live &&
                piece === null &&
                pendingSquare !== null &&
                sameSquare(pendingSquare, square);
              const playable = canPlay && piece === null && !isPending;
              const gain = gains.get(index);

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
                    seat,
                    isLastMove: lastMove !== null && sameSquare(lastMove, square),
                    isPending,
                    ...(gain === undefined ? {} : { gain }),
                  })}
                  onClick={() => {
                    if (playable) {
                      onPlay(square);
                    }
                  }}
                  className={`group/square relative flex min-h-0 min-w-0 items-center justify-center ${
                    playable ? "cursor-pointer" : "cursor-default"
                  } focus-visible:z-10`}
                >
                  <span
                    aria-hidden="true"
                    className={`absolute inset-[2px] rounded-sm transition-colors ${tileClass(
                      piece !== null,
                      isPending ? seat : null,
                      playable,
                    )}`}
                  />
                  {piece === null ? null : (
                    <Counter
                      player={piece}
                      isSingleton={singletons.has(index)}
                      isLastMove={lastMove !== null && sameSquare(lastMove, square)}
                    />
                  )}
                  {isPending ? (
                    <span
                      aria-hidden="true"
                      data-player-color={seat}
                      className={`relative z-3 block aspect-square w-[66%] rounded-full border-2 border-dashed ${
                        seat === 1 ? "border-pen-1" : "border-pen-2"
                      }`}
                    />
                  ) : null}
                  {piece === null && !isPending && gain !== undefined ? (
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

function tileClass(taken: boolean, pending: Player | null, playable: boolean): string {
  if (pending !== null) {
    return pending === 1 ? "bg-pen-1-soft" : "bg-pen-2-soft";
  }
  if (taken) {
    return "bg-tile-hi";
  }
  return playable ? "bg-tile hover:bg-pen-1-soft" : "bg-tile";
}

type LabelInput = {
  notation: string;
  piece: Player | null;
  seat: Player;
  isLastMove: boolean;
  isPending: boolean;
  gain?: number;
};

function squareLabel({ notation, piece, seat, isLastMove, isPending, gain }: LabelInput): string {
  if (isPending) {
    return `${notation}, your move is being sent`;
  }

  if (piece !== null) {
    const whose = piece === seat ? "yours" : "theirs";
    return `${notation}, player ${piece}, ${whose}${isLastMove ? ", last move" : ""}`;
  }

  if (gain === undefined) {
    return `${notation}, empty`;
  }

  return `${notation}, empty, worth ${gain < 0 ? "minus " : ""}${formatPoints(gain)} ${gain === 1 ? "point" : "points"}`;
}
