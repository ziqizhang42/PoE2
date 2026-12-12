import {
  allSquares,
  createEmptyBoard,
  isBoardFull,
  isEmptySquare,
  placePiece,
  PLAYER_ONE,
  PLAYER_TWO,
} from "./board.js";
import type { Board, Player, Square } from "./board.js";
import { validateMove } from "./move.js";
import type { MoveError } from "./move.js";
import { resultIfFull } from "./score.js";
import type { GameResult } from "./score.js";
import { isValidVariant, normalizeVariant, STANDARD_VARIANT, variantBase } from "./variant.js";
import type { Variant } from "./variant.js";

/** Canonical board and move history; ply, turn, and completion are derived. */
export interface Game {
  /** The board size, handicap and base, fixed for the whole game. */
  readonly variant: Variant;
  readonly board: Board;
  readonly moves: readonly Square[];
}

export type MoveResult =
  | {
      readonly accepted: true;
      readonly game: Game;
      /** The terminal result when this move filled the board, else `null`. */
      readonly result: GameResult | null;
    }
  | {
      readonly accepted: false;
      readonly error: MoveError;
      /** The original game, unchanged. */
      readonly game: Game;
      /** The terminal result when the game was already over, else `null`. */
      readonly result: GameResult | null;
    };

export type ReplayResult =
  | { readonly ok: true; readonly game: Game }
  | {
      readonly ok: false;
      readonly error: MoveError;
      /** Index in the sequence of the move that was rejected. */
      readonly index: number;
      /** The game as it stood before the rejected move. */
      readonly game: Game;
    };

/** A new game under `variant`; throws for a size, handicap or base no game allows. */
export function createGame(variant: Variant = STANDARD_VARIANT): Game {
  if (!isValidVariant(variant)) {
    throw new RangeError("board size, handicap or base is out of range");
  }
  return {
    variant: normalizeVariant(variant),
    board: createEmptyBoard(variant.boardSize),
    moves: [],
  };
}

export function ply(game: Game): number {
  return game.moves.length;
}

export function sideToMove(game: Game): Player {
  return game.moves.length % 2 === 0 ? PLAYER_ONE : PLAYER_TWO;
}

export function isGameOver(game: Game): boolean {
  return isBoardFull(game.board);
}

export function legalMoves(game: Game): readonly Square[] {
  if (isGameOver(game)) {
    return [];
  }
  return allSquares(game.variant.boardSize).filter((square) => isEmptySquare(game.board, square));
}

/** The terminal result, or `null` while the board still has empty squares. */
export function gameResult(game: Game): GameResult | null {
  return resultIfFull(game.board, game.variant.handicapHalfPoints, variantBase(game.variant));
}

/**
 * Play `square` for the side to move.
 *
 * The result is reported either way, so a move rejected after the board filled
 * still exposes the terminal result.
 */
export function applyMove(game: Game, square: Square): MoveResult {
  const error = validateMove(game.board, square);
  if (error !== null) {
    return { accepted: false, error, game, result: gameResult(game) };
  }

  // Copy the caller's square before storing it. Holding the original would let
  // a later mutation of that object drift the history away from the board.
  const recordedSquare: Square = { row: square.row, col: square.col };
  const next: Game = {
    variant: game.variant,
    board: placePiece(game.board, sideToMove(game), recordedSquare),
    moves: [...game.moves, recordedSquare],
  };

  return { accepted: true, game: next, result: gameResult(next) };
}

/** Rebuild a game by applying `moves` in order to a fresh empty game under `variant`. */
export function replay(
  moves: readonly Square[],
  variant: Variant = STANDARD_VARIANT,
): ReplayResult {
  let game = createGame(variant);

  for (const [index, square] of moves.entries()) {
    const result = applyMove(game, square);
    if (!result.accepted) {
      return { ok: false, error: result.error, index, game };
    }
    game = result.game;
  }

  return { ok: true, game };
}
