/** What the remaining-time graph draws, derived from a live snapshot or a replay. */

import type { GameReplay, GameSnapshot, RemainingClockTime } from "@poe2/protocol";
import { PLAYER_ONE, PLAYER_TWO, type Player } from "@poe2/rules";

import { formatClock } from "../time-control.ts";
import type { ClockReading } from "./use-game-clock.ts";

/** The clock after the last move: still running, or stopped by a timeout or resignation. */
export type ClockTailKind = "live" | "stopped";

export interface ClockTrace {
  /** Both players' configured starting balance. */
  readonly initialMs: number;
  /** Balances just after each move, increment included, in move order. */
  readonly afterMoves: readonly RemainingClockTime[];
  /** Balances while the next move is pending, drawn one move on. Null when the board filled. */
  readonly tail: { readonly kind: ClockTailKind; readonly remainingMs: RemainingClockTime } | null;
}

export interface ClockSample {
  /** Horizontal position in moves; a sample's index always equals its ply. */
  readonly ply: number;
  readonly kind: "start" | "move" | ClockTailKind;
  readonly playerOne: number;
  readonly playerTwo: number;
}

/**
 * Samples up to `throughPly`. Later moves are absent rather than flat, and the
 * tail appears only once every move is shown.
 */
export function clockSamples(
  trace: ClockTrace,
  throughPly: number = trace.afterMoves.length,
): ClockSample[] {
  const samples: ClockSample[] = [
    { ply: 0, kind: "start", playerOne: trace.initialMs, playerTwo: trace.initialMs },
  ];
  const shown = trace.afterMoves.slice(0, Math.max(0, throughPly));
  for (const [index, balance] of shown.entries()) {
    samples.push({ ply: index + 1, kind: "move", ...balance });
  }
  if (trace.tail !== null && throughPly >= trace.afterMoves.length) {
    samples.push({
      ply: trace.afterMoves.length + 1,
      kind: trace.tail.kind,
      ...trace.tail.remainingMs,
    });
  }
  return samples;
}

/** Top of the vertical scale, over the whole trace so scrubbing never rescales it. */
export function clockScaleMs(trace: ClockTrace): number {
  const balances = [...trace.afterMoves, ...(trace.tail === null ? [] : [trace.tail.remainingMs])];
  return Math.max(
    1,
    trace.initialMs,
    ...balances.flatMap((balance) => [balance.playerOne, balance.playerTwo]),
  );
}

/** Last ply a finished trace draws: its final move, or the move its tail interrupted. */
export function clockTraceEnd(trace: ClockTrace): number {
  return trace.afterMoves.length + (trace.tail === null ? 0 : 1);
}

/** The player whose clock the tail moves: whoever was to play the next move. */
export function tailPlayer(trace: ClockTrace): Player {
  return trace.afterMoves.length % 2 === 0 ? PLAYER_ONE : PLAYER_TWO;
}

export function sampleLabel(sample: ClockSample): string {
  switch (sample.kind) {
    case "start":
      return "Start";
    case "move":
      return `After move ${String(sample.ply)}`;
    case "live":
      return "Now";
    case "stopped":
      return "When the game ended";
  }
}

/** One sentence for the graph's image label: the latest balances drawn. */
export function describeClockSamples(samples: readonly ClockSample[]): string {
  const latest = samples.at(-1);
  if (latest === undefined) {
    return "Time left: nothing to draw yet.";
  }
  const when =
    latest.kind === "start"
      ? "at the start"
      : latest.kind === "move"
        ? `after move ${String(latest.ply)}`
        : latest.kind === "live"
          ? "now"
          : "when the game ended";
  return `Time left ${when}: Player 1 ${formatClock(latest.playerOne)}, Player 2 ${formatClock(latest.playerTwo)}.`;
}

export const UNTIMED = "This game is untimed, so there is no clock to graph.";

/** Why a game page cannot draw its clocks, or null when it can. */
export function liveClockUnavailable(game: GameSnapshot): string | null {
  if (game.timeControl.kind === "untimed") {
    return UNTIMED;
  }
  return game.clock === null ? "The clocks start when the game does." : null;
}

export function liveClockTrace(game: GameSnapshot, reading: ClockReading): ClockTrace | null {
  if (game.timeControl.kind === "untimed") {
    return null;
  }
  if (game.status === "active" && game.clock !== null) {
    return {
      initialMs: game.timeControl.initialMs,
      afterMoves: game.clock.afterMoves,
      tail: {
        kind: "live",
        remainingMs: { playerOne: reading.playerOne, playerTwo: reading.playerTwo },
      },
    };
  }
  if (game.status === "finished" && game.clock !== null) {
    return {
      initialMs: game.timeControl.initialMs,
      afterMoves: game.clock.afterMoves,
      tail:
        game.outcome.reason === "board_full"
          ? null
          : { kind: "stopped", remainingMs: game.clock.remainingMs },
    };
  }
  return null;
}

/** A finished game's recorded clocks, or null for an untimed game. */
export function replayClockTrace(
  game: Pick<GameReplay, "timeControl" | "clockHistory" | "outcome">,
): ClockTrace | null {
  if (game.timeControl.kind === "untimed" || game.clockHistory === null) {
    return null;
  }
  return {
    initialMs: game.timeControl.initialMs,
    afterMoves: game.clockHistory.moves.map((move) => move.remainingMs),
    tail:
      game.outcome.reason === "board_full"
        ? null
        : { kind: "stopped", remainingMs: game.clockHistory.final.remainingMs },
  };
}
