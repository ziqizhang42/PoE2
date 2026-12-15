import type { AuthUser, GameSnapshot } from "@poe2/protocol";
import {
  formatSquare,
  marginHalfPoints,
  PLAYER_ONE,
  type Player,
  type ScoreByPlayer,
} from "@poe2/rules";

import type { StatusTone } from "../../ui/status-tone.ts";
import { formatHalfPoints } from "../../board/half-points.ts";
import { describeMargin, resultFor } from "../outcome.ts";

export interface PlayersBySeat {
  readonly playerOne: AuthUser | null;
  readonly playerTwo: AuthUser | null;
}

/** Resolves the waiting snapshot's owner representation into physical seats. */
export function playersBySeat(game: GameSnapshot): PlayersBySeat {
  if (game.status !== "waiting") {
    return game.players;
  }

  return game.creatorSeat === PLAYER_ONE
    ? { playerOne: game.players.playerOne, playerTwo: null }
    : { playerOne: null, playerTwo: game.players.playerOne };
}

export function seatOf(game: GameSnapshot, viewer: AuthUser): Player | null {
  const players = playersBySeat(game);
  if (players.playerOne?.id === viewer.id) {
    return 1;
  }
  if (players.playerTwo?.id === viewer.id) {
    return 2;
  }
  return null;
}

export function opponentOf(game: GameSnapshot, seat: Player): AuthUser | null {
  const players = playersBySeat(game);
  return seat === 1 ? players.playerTwo : players.playerOne;
}

export interface Standing {
  readonly tone: StatusTone;
  readonly title: string;
  readonly detail: string | null;
}

/** The game in a line: who it waits on, or how it ended. */
export function describeStanding(game: GameSnapshot, seat: Player): Standing {
  const opponent = opponentOf(game, seat)?.username ?? "your opponent";

  if (game.status === "waiting") {
    return { tone: "wait", title: "Waiting for an opponent", detail: null };
  }

  if (game.status === "ready_check") {
    const mine = seat === 1 ? game.readyCheck.playerOneReady : game.readyCheck.playerTwoReady;
    return {
      tone: "wait",
      title: mine ? `Waiting for ${opponent} to confirm` : "Confirm you're ready",
      detail: null,
    };
  }

  if (game.status === "active") {
    const last = game.moves.at(-1);
    return game.sideToMove === seat
      ? {
          tone: "info",
          title: "Your turn",
          detail: last === undefined ? null : `${opponent} played ${formatSquare(last)}.`,
        }
      : { tone: "wait", title: `${opponent}'s turn`, detail: null };
  }

  const result = resultFor(game.outcome, seat);
  if (result === "drew") {
    return { tone: "wait", title: "Draw", detail: null };
  }
  const margin = describeMargin(game.outcome, game.scores, game.variant.handicapHalfPoints);
  return {
    tone: result === "won" ? "info" : "alarm",
    title: result === "won" ? `You won ${margin}` : `You lost ${margin}`,
    detail: null,
  };
}

/** Whether the board takes a move from this player now; the server remains authoritative. */
export interface MoveGate {
  readonly allowed: boolean;
}

export function moveGate(
  game: GameSnapshot,
  seat: Player,
  canCommand: boolean,
  moveInFlight: boolean,
): MoveGate {
  return {
    allowed: game.status === "active" && canCommand && game.sideToMove === seat && !moveInFlight,
  };
}

export interface MarginReadout {
  /** `null` when level, which a whole-point handicap such as the standard 7 allows. */
  readonly leader: Player | null;
  readonly lead: string;
  readonly halfPoints: number;
}

export function marginReadout(scores: ScoreByPlayer, handicapHalfPoints: number): MarginReadout {
  const halfPoints = marginHalfPoints(scores, handicapHalfPoints);
  return {
    leader: halfPoints === 0 ? null : halfPoints > 0 ? 1 : 2,
    lead: formatHalfPoints(halfPoints),
    halfPoints,
  };
}
