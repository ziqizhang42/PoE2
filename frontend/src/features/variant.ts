/** How a game's board size and handicap are offered and described. */

import {
  canDraw,
  defaultHandicapHalfPoints,
  isStandardVariant,
  MAX_HANDICAP_HALF_POINTS,
  MIN_HANDICAP_HALF_POINTS,
  PLAYER_TWO_HANDICAP_HALF_POINTS,
  type Variant,
} from "@poe2/rules";

import { formatHalfPoints } from "../board/half-points.ts";

/** Sizes the pickers offer. The rules take any odd size from 3 through 11. */
export const OFFERED_BOARD_SIZES: readonly number[] = [5, 7];

/** Every handicap a game can have, in half-point steps. */
export const HANDICAP_CHOICES: readonly number[] = Array.from(
  { length: MAX_HANDICAP_HALF_POINTS - MIN_HANDICAP_HALF_POINTS + 1 },
  (_unused, index) => MIN_HANDICAP_HALF_POINTS + index,
);

/**
 * The handicap a board of `size` starts with: its known default, or the
 * standard game's where none is known yet.
 */
export function startingHandicap(size: number): number {
  return defaultHandicapHalfPoints(size) ?? PLAYER_TWO_HANDICAP_HALF_POINTS;
}

export function variantOfSize(size: number): Variant {
  return { boardSize: size, handicapHalfPoints: startingHandicap(size) };
}

export function sameVariant(left: Variant, right: Variant): boolean {
  return left.boardSize === right.boardSize && left.handicapHalfPoints === right.handicapHalfPoints;
}

export function formatBoardSize(size: number): string {
  return `${String(size)}×${String(size)}`;
}

/** "5½-point handicap", or "no handicap". */
export function formatHandicap(halfPoints: number): string {
  return halfPoints === 0 ? "no handicap" : `${formatHalfPoints(halfPoints)}-point handicap`;
}

/** "5×5, 8-point handicap". */
export function formatVariant(variant: Variant): string {
  return `${formatBoardSize(variant.boardSize)}, ${formatHandicap(variant.handicapHalfPoints)}`;
}

/** What these settings mean for how a game can end, and whether it can be rated. */
export function describeVariant(variant: Variant): string {
  if (isStandardVariant(variant)) {
    return "The standard game, and the only one that can be rated. Every full board has a winner.";
  }
  return canDraw(variant)
    ? "A whole-point handicap lets a full board finish level, which is a draw."
    : "With a half point in the handicap, every full board has a winner.";
}
