import { BOARD_SIZE, isValidBoardSize } from "./board.js";
import { isValidHandicap, PLAYER_TWO_HANDICAP_HALF_POINTS } from "./score.js";

/** The settings a game is played under: how big the board is and Player 2's head start. */
export interface Variant {
  /** The board is `boardSize` squares on each side. */
  readonly boardSize: number;
  /** Player 2's head start in half-points. Even values are whole points, so ties can draw. */
  readonly handicapHalfPoints: number;
}

/** The rated game: 7×7 with Player 2 starting 5½ points ahead. */
export const STANDARD_VARIANT: Variant = {
  boardSize: BOARD_SIZE,
  handicapHalfPoints: PLAYER_TWO_HANDICAP_HALF_POINTS,
};

/**
 * The handicap that makes each solved or studied size fair. Perfect play
 * leaves Player 1 exactly 7 points ahead on 3×3 and 8 on 5×5, so those make
 * perfect play a draw.
 */
const DEFAULT_HANDICAPS: ReadonlyMap<number, number> = new Map([
  [3, 14],
  [5, 16],
  [7, PLAYER_TWO_HANDICAP_HALF_POINTS],
]);

export function isValidVariant(variant: Variant): boolean {
  return isValidBoardSize(variant.boardSize) && isValidHandicap(variant.handicapHalfPoints);
}

export function isStandardVariant(variant: Variant): boolean {
  return (
    variant.boardSize === STANDARD_VARIANT.boardSize &&
    variant.handicapHalfPoints === STANDARD_VARIANT.handicapHalfPoints
  );
}

/** The handicap a new game of this size starts with, or `null` where none is known yet. */
export function defaultHandicapHalfPoints(boardSize: number): number | null {
  return DEFAULT_HANDICAPS.get(boardSize) ?? null;
}

/** True when the handicap is a whole number of points, so the game can end level. */
export function canDraw(variant: Variant): boolean {
  return variant.handicapHalfPoints % 2 === 0;
}
