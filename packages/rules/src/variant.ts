import { baseValue, isValidBase, STANDARD_BASE } from "./base.js";
import type { BaseId } from "./base.js";
import { BOARD_SIZE, isValidBoardSize } from "./board.js";
import { isValidHandicap, PLAYER_TWO_HANDICAP_HALF_POINTS } from "./score.js";

/**
 * The settings a game is played under: how big the board is, Player 2's head
 * start, and the base its lines grow by.
 */
export interface Variant {
  /** The board is `boardSize` squares on each side. */
  readonly boardSize: number;
  /** Player 2's head start in half-points. Even values are whole points, so ties can draw. */
  readonly handicapHalfPoints: number;
  /**
   * A line of X pieces is worth base^(X-1). Left out for the standard base 2,
   * which is how every game but a casual one with another base is written.
   */
  readonly base?: BaseId;
}

/** The rated game: 7×7 with Player 2 starting 7 points ahead, so it can be drawn. */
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
  return (
    isValidBoardSize(variant.boardSize) &&
    isValidHandicap(variant.handicapHalfPoints) &&
    isValidBase(variantBase(variant))
  );
}

/** The variant's base: 2 unless it names another. */
export function variantBase(variant: Variant): BaseId {
  return variant.base ?? STANDARD_BASE;
}

/** The variant in its one written form: its base left out when it is 2. */
export function normalizeVariant(variant: Variant): Variant {
  const base = variantBase(variant);
  return {
    boardSize: variant.boardSize,
    handicapHalfPoints: variant.handicapHalfPoints,
    ...(base === STANDARD_BASE ? {} : { base }),
  };
}

export function sameVariant(left: Variant, right: Variant): boolean {
  return (
    left.boardSize === right.boardSize &&
    left.handicapHalfPoints === right.handicapHalfPoints &&
    variantBase(left) === variantBase(right)
  );
}

export function isStandardVariant(variant: Variant): boolean {
  return sameVariant(variant, STANDARD_VARIANT);
}

/** The handicap a new game of this size starts with, or `null` where none is known yet. */
export function defaultHandicapHalfPoints(boardSize: number): number | null {
  return DEFAULT_HANDICAPS.get(boardSize) ?? null;
}

/**
 * True when a full board can end level. Under a whole-number base scores are
 * whole, so only a whole-point handicap allows it; under another base scores
 * are fractions, which might make up any handicap.
 */
export function canDraw(variant: Variant): boolean {
  return !Number.isInteger(baseValue(variantBase(variant))) || variant.handicapHalfPoints % 2 === 0;
}
