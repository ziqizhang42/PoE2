/** How a game's board size and handicap are offered and described. */

import {
  defaultHandicapHalfPoints,
  PLAYER_TWO_HANDICAP_HALF_POINTS,
  type Variant,
} from "@poe2/rules";

import { formatHalfPoints } from "../board/half-points.ts";

/** Sizes the pickers offer. The rules take any odd size from 3 through 11. */
export const OFFERED_BOARD_SIZES: readonly number[] = [3, 5, 7];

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
