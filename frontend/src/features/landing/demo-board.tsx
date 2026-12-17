import { BOARD_SIZE, formatSquare, squareIndex } from "@poe2/rules";

import { BoardFrame } from "../../board/board-frame.tsx";
import {
  filesOf,
  gridColumns,
  gridRows,
  pieceAt,
  ranksOf,
  sameSquare,
} from "../../board/board-model.ts";
import { Counter } from "../../board/counter.tsx";
import { RunBands } from "../../board/run-bands.tsx";
import type { ReplayFrame } from "../../board/replay-script.ts";

/** Decorative playback board kept out of the accessibility tree while repainting. */
export function DemoBoard({ frame }: { frame: ReplayFrame }) {
  const lastMove = frame.moves.at(-1) ?? null;

  const line =
    lastMove === null
      ? undefined
      : frame.runs.runs
          .filter((run) => run.squares.some((square) => sameSquare(square, lastMove)))
          .sort((a, b) => b.length - a.length)[0];

  return (
    <div>
      <div aria-hidden="true">
        <BoardFrame
          size={BOARD_SIZE}
          labelled={false}
          sizeClass="max-w-[480px]"
          overlay={<RunBands runs={frame.runs.runs} size={BOARD_SIZE} />}
        >
          <div className="absolute inset-[5px] grid" style={gridRows(BOARD_SIZE)}>
            {ranksOf(BOARD_SIZE).map((row) => (
              <div key={row} className="grid" style={gridColumns(BOARD_SIZE)}>
                {filesOf(BOARD_SIZE).map((col) => {
                  const square = { row, col };
                  const piece = pieceAt(frame.board, square);

                  return (
                    <div
                      key={formatSquare(square)}
                      className="relative flex min-h-0 min-w-0 items-center justify-center"
                    >
                      <span
                        className={`absolute inset-[2px] rounded-sm ${
                          piece === null ? "bg-tile" : "bg-tile-hi"
                        }`}
                      />
                      {piece === null ? null : (
                        <Counter
                          player={piece}
                          isSingleton={frame.runs.singletons.has(squareIndex(square))}
                          isLastMove={lastMove !== null && sameSquare(lastMove, square)}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </BoardFrame>
      </div>
      <p className="mt-3 text-center text-sm text-ink-2">
        {lastMove === null ? (
          "Watch how lines score as the board fills."
        ) : line === undefined ? (
          `${formatSquare(lastMove)} stands alone for 1 point.`
        ) : (
          <>
            {formatSquare(lastMove)} makes a line of {line.length} worth{" "}
            <strong className={line.player === 1 ? "text-pen-1-text" : "text-pen-2-text"}>
              {line.value} points
            </strong>
            .
          </>
        )}
      </p>
    </div>
  );
}
