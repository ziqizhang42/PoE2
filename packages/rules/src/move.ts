import {
  BOARD_SIZE,
  isBoardFull,
  isEmptySquare,
  isValidSquare,
  MAX_BOARD_SIZE,
  sideOf,
} from "./board.js";
import type { Board, Square } from "./board.js";

/** Rejection reasons, named exactly as the engine names them. */
export type MoveError = "out_of_bounds" | "game_over" | "occupied";

export const MOVE_ERRORS: readonly MoveError[] = ["out_of_bounds", "game_over", "occupied"];

const FIRST_FILE = "a".codePointAt(0) ?? 0;
/** A file letter, then a rank from 1 with no leading zero: `a1`, `g7`, `k11`. */
const NOTATION = /^([a-z])([1-9]\d?)$/u;

/**
 * Why `square` cannot be played on `board`, or `null` when it is legal.
 *
 * Precedence is out-of-bounds, then game over, then occupied, so a square off
 * the board reports `out_of_bounds` even once the game has ended, and any
 * square on a full board reports `game_over` rather than `occupied`.
 */
export function validateMove(board: Board, square: Square): MoveError | null {
  if (!isValidSquare(square, sideOf(board))) {
    return "out_of_bounds";
  }
  if (isBoardFull(board)) {
    return "game_over";
  }
  if (!isEmptySquare(board, square)) {
    return "occupied";
  }
  return null;
}

/**
 * The square `text` names on a board of `size`, or `null` if it is not a
 * square there. The file may be uppercase.
 */
export function parseSquare(text: string, size: number = BOARD_SIZE): Square | null {
  const match = NOTATION.exec(text.toLowerCase());
  if (match === null) {
    return null;
  }
  const [, file = "", rank = ""] = match;
  const square = { row: Number(rank) - 1, col: (file.codePointAt(0) ?? Number.NaN) - FIRST_FILE };

  return isValidSquare(square, size) ? square : null;
}

/**
 * `square` in lowercase notation, such as `c3` or `k11`.
 *
 * Throws for a square off even the largest board. The engine returns an empty
 * string there; this package raises instead, matching `lineScore` and keeping
 * an unusable coordinate from silently becoming an empty label.
 */
export function formatSquare(square: Square): string {
  if (!isValidSquare(square, MAX_BOARD_SIZE)) {
    throw new RangeError(
      `square must be inside the ${String(MAX_BOARD_SIZE)}x${String(MAX_BOARD_SIZE)} board`,
    );
  }

  return String.fromCodePoint(FIRST_FILE + square.col) + String(square.row + 1);
}
