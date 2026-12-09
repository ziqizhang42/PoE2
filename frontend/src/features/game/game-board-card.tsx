import { useMemo, useState } from "react";

import type { GameSnapshot } from "@poe2/protocol";
import { cellCount, type Player, type Square } from "@poe2/rules";

import { ExponentLadder } from "../../board/exponent-ladder.tsx";
import { progression } from "../../board/progression.ts";
import { Scrubber } from "../../board/scrubber.tsx";
import type { TimelineLook } from "../../board/timeline-chart.ts";
import { usePlyNavigationKeys } from "../../board/use-ply-navigation-keys.ts";
import { Button } from "../../ui/button.tsx";
import { CARD, HINT } from "../../ui/classes.ts";
import { gameAt } from "../move-tree/move-tree.ts";
import { Board } from "./board.tsx";
import type { MoveGate } from "./game-state.ts";

/** An earlier position being looked at, which holds only until the next move is played. */
interface LookBack {
  readonly ply: number;
  /** How many moves were played when it was chosen. */
  readonly at: number;
}

/**
 * The live board, with the game so far in a strip beneath it to step back
 * through, as Back, Forward, the strip or the arrow keys choose. An earlier
 * position is only looked at, never played on, and the next move played
 * returns the board to the live position, so neither player misses it.
 */
export function GameBoardCard({
  game,
  seat,
  gate,
  pendingSquare,
  onPlay,
  showingGains,
  showLadder,
  look,
}: {
  readonly game: GameSnapshot;
  readonly seat: Player;
  readonly gate: MoveGate;
  readonly pendingSquare: Square | null;
  readonly onPlay: (square: Square) => void;
  readonly showingGains: boolean;
  readonly showLadder: boolean;
  readonly look: TimelineLook;
}) {
  const [lookBack, setLookBack] = useState<LookBack | null>(null);
  const livePly = game.moves.length;
  const ply = lookBack !== null && lookBack.at === livePly ? lookBack.ply : livePly;
  const lookingBack = ply < livePly;
  const started = game.status === "active" || game.status === "finished";

  const lead = useMemo(() => progression(game.moves, game.variant), [game.moves, game.variant]);
  const earlier = useMemo(
    () => (lookingBack ? gameAt(game.moves.slice(0, ply), game.variant) : null),
    [lookingBack, game.moves, game.variant, ply],
  );

  const seek = (target: number): void => {
    const clamped = Math.min(Math.max(target, 0), livePly);
    setLookBack(clamped === livePly ? null : { ply: clamped, at: livePly });
  };

  usePlyNavigationKeys({ ply, finalPly: livePly, onSeek: seek });

  return (
    <>
      <section className={CARD} aria-labelledby="board-title">
        <h2 id="board-title" className="sr-only">
          Board
        </h2>
        <Board
          game={game}
          earlier={earlier}
          seat={seat}
          gate={gate}
          pendingSquare={pendingSquare}
          onPlay={onPlay}
        />
        <p className={HINT}>
          {lookingBack
            ? `${ply === 0 ? "This is the empty board" : `This is the board after move ${String(ply)}`}, not the live one. Go back to the live position to play.`
            : gate.allowed
              ? showingGains
                ? "Each empty square shows what it would add to your score. Move with the arrow keys, play with Enter."
                : "Move with the arrow keys, play with Enter."
              : gate.reason}
        </p>

        {started ? (
          <div role="group" aria-label="Game so far" className="mt-4 border-t border-line pt-4">
            <Scrubber
              progression={lead}
              moves={game.moves}
              ply={ply}
              boardFull={game.status === "finished" && game.outcome.reason === "board_full"}
              completeScoreTimeline
              axisFinalPly={cellCount(game.variant.boardSize)}
              onSeek={seek}
              look={look}
            />
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                disabled={ply === 0}
                onClick={() => {
                  seek(ply - 1);
                }}
              >
                Back
              </Button>
              <Button
                size="sm"
                disabled={!lookingBack}
                onClick={() => {
                  seek(ply + 1);
                }}
              >
                Forward
              </Button>
              {lookingBack ? (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    seek(livePly);
                  }}
                >
                  Back to the live position
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
      </section>

      {showLadder ? <ExponentLadder board={earlier?.board ?? game.board} /> : null}
    </>
  );
}
