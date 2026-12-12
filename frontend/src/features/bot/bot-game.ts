/**
 * A game against the bot, played and kept entirely in this browser. Only your
 * side has a clock: it runs on your turn, wherever you are, and never pauses.
 */

import type { GameOutcome, GameOutcomeReason, GameReplay, TimeControl } from "@poe2/protocol";
import {
  applyMove,
  opponent,
  replay,
  sideToMove,
  type Game,
  type Player,
  type Square,
  type Variant,
} from "@poe2/rules";

import type { PlayedGame } from "../game/board.tsx";
import type { BotOpponent } from "./bot-opponent.ts";

export interface BotGameOutcome {
  readonly reason: GameOutcomeReason;
  /** `null` for a draw. */
  readonly winner: Player | null;
  /** Milliseconds since the epoch. */
  readonly finishedAt: number;
}

export interface BotGame {
  readonly id: string;
  readonly variant: Variant;
  readonly humanSeat: Player;
  readonly opponent: BotOpponent;
  /** Your clock. The bot has none. */
  readonly timeControl: TimeControl;
  readonly moves: readonly Square[];
  /** How long each move took, yours and the bot's, in milliseconds. */
  readonly moveTimesMs: readonly number[];
  /**
   * Your clock's balance, null when untimed. On your turn it is the balance
   * the turn began with: what is left is that less the time since.
   */
  readonly remainingMs: number | null;
  /** When the side to move began its turn, in milliseconds since the epoch. */
  readonly turnStartedAt: number;
  /** Milliseconds since the epoch. */
  readonly createdAt: number;
  readonly outcome: BotGameOutcome | null;
}

export interface NewBotGame {
  readonly id: string;
  readonly now: number;
  readonly variant: Variant;
  readonly humanSeat: Player;
  readonly opponent: BotOpponent;
  readonly timeControl: TimeControl;
}

export function startBotGame({
  id,
  now,
  variant,
  humanSeat,
  opponent: bot,
  timeControl,
}: NewBotGame): BotGame {
  return {
    id,
    variant,
    humanSeat,
    opponent: bot,
    timeControl,
    moves: [],
    moveTimesMs: [],
    remainingMs: timeControl.kind === "timed" ? timeControl.initialMs : null,
    turnStartedAt: now,
    createdAt: now,
    outcome: null,
  };
}

export function botSeat(game: BotGame): Player {
  return opponent(game.humanSeat);
}

/** Whose turn it is, or null once the game is over. */
export function botGameTurn(game: BotGame): Player | null {
  if (game.outcome !== null) {
    return null;
  }
  return game.moves.length % 2 === 0 ? 1 : 2;
}

export function isHumanTurn(game: BotGame): boolean {
  return botGameTurn(game) === game.humanSeat;
}

export function isBotTurn(game: BotGame): boolean {
  return botGameTurn(game) === botSeat(game);
}

/** The position after the game's moves. Saved games are checked when read, so it never fails. */
export function botGamePosition(game: BotGame): Game {
  const rebuilt = replay(game.moves, game.variant);
  if (!rebuilt.ok) {
    throw new RangeError(`move ${String(rebuilt.index + 1)} of a game against the bot is illegal`);
  }
  return rebuilt.game;
}

/** What your clock shows at `now`, or null when untimed. */
export function humanClockAt(game: BotGame, now: number): number | null {
  if (game.remainingMs === null) {
    return null;
  }
  if (!isHumanTurn(game)) {
    return game.remainingMs;
  }
  return Math.max(0, game.remainingMs - Math.max(0, now - game.turnStartedAt));
}

/**
 * The game as it stands at `now`: lost on time if your clock ran out, which can
 * have happened while the page was closed. Otherwise the same game.
 */
export function settleBotGame(game: BotGame, now: number): BotGame {
  if (game.remainingMs === null || !isHumanTurn(game)) {
    return game;
  }
  if (now - game.turnStartedAt < game.remainingMs) {
    return game;
  }
  return {
    ...game,
    remainingMs: 0,
    outcome: {
      reason: "timeout",
      winner: botSeat(game),
      finishedAt: game.turnStartedAt + game.remainingMs,
    },
  };
}

/**
 * Plays `square` for the side to move at `now`, or returns null when it is not
 * a legal move. Your move after your clock has run out loses on time instead.
 */
export function playBotGameMove(game: BotGame, square: Square, now: number): BotGame | null {
  const mover = botGameTurn(game);
  if (mover === null) {
    return null;
  }
  const settled = settleBotGame(game, now);
  if (settled !== game) {
    return settled;
  }

  const played = applyMove(botGamePosition(game), square);
  if (!played.accepted) {
    return null;
  }

  const elapsed = Math.max(0, now - game.turnStartedAt);
  const human = mover === game.humanSeat;
  const remainingMs =
    human && game.remainingMs !== null && game.timeControl.kind === "timed"
      ? game.remainingMs - elapsed + game.timeControl.incrementMs
      : game.remainingMs;

  return {
    ...game,
    moves: played.game.moves,
    moveTimesMs: [...game.moveTimesMs, elapsed],
    remainingMs,
    turnStartedAt: now,
    outcome:
      played.result === null
        ? null
        : { reason: "board_full", winner: played.result.winner, finishedAt: now },
  };
}

/** You resign at `now`: the bot wins, and your clock stops where it was. */
export function resignBotGame(game: BotGame, now: number): BotGame {
  if (game.outcome !== null) {
    return game;
  }
  const settled = settleBotGame(game, now);
  if (settled !== game) {
    return settled;
  }
  return {
    ...game,
    remainingMs: humanClockAt(game, now),
    outcome: { reason: "resignation", winner: botSeat(game), finishedAt: now },
  };
}

/** The game as the board, its strip and the score read it. */
export function botPlayedGame(game: BotGame, position: Game): PlayedGame {
  return {
    variant: game.variant,
    board: position.board,
    moves: position.moves,
    rated: false,
    status: game.outcome === null ? "active" : "finished",
    sideToMove: game.outcome === null ? sideToMove(position) : null,
    outcome: game.outcome,
  };
}

export function botGameOutcome(outcome: BotGameOutcome): GameOutcome {
  return {
    reason: outcome.reason,
    winner: outcome.winner,
    finishedAt: new Date(outcome.finishedAt).toISOString(),
  };
}

/** A finished game in the shape the replay reads. The bot keeps no clock, so neither does this. */
export function botGameRecord(
  game: BotGame & { readonly outcome: BotGameOutcome },
): Omit<GameReplay, "players"> {
  return {
    id: game.id,
    rated: false,
    timeControl: game.timeControl,
    variant: game.variant,
    moves: game.moves,
    clockHistory: null,
    outcome: botGameOutcome(game.outcome),
    createdAt: new Date(game.createdAt).toISOString(),
  };
}
