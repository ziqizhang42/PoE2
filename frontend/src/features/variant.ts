/** How a game's board size, handicap and base are offered and described. */

import {
  baseInfo,
  defaultHandicapHalfPoints,
  isStandardBase,
  normalizeVariant,
  PLAYER_TWO_HANDICAP_HALF_POINTS,
  sameVariant as sameRulesVariant,
  STANDARD_BASE,
  variantBase,
  type BaseId,
  type Variant,
} from "@poe2/rules";

import { formatHalfPoints } from "../board/half-points.ts";

/** Sizes the engine plays, so the ones the analysis board and the bot offer. */
export const OFFERED_BOARD_SIZES: readonly number[] = [3, 5, 7];

/**
 * Sizes a casual game against another player can take: every one the rules
 * allow, including 9×9 and 11×11, which have no engine yet.
 */
export const CASUAL_BOARD_SIZES: readonly number[] = [3, 5, 7, 9, 11];

/**
 * The handicap a board of `size` starts with: its known default, or the
 * standard game's where none is known yet.
 */
export function startingHandicap(size: number): number {
  return defaultHandicapHalfPoints(size) ?? PLAYER_TWO_HANDICAP_HALF_POINTS;
}

/** A board of `size` at its usual handicap, under `base`. */
export function variantOfSize(size: number, base: BaseId = STANDARD_BASE): Variant {
  return normalizeVariant({ boardSize: size, handicapHalfPoints: startingHandicap(size), base });
}

export function sameVariant(left: Variant, right: Variant): boolean {
  return sameRulesVariant(left, right);
}

export function formatBoardSize(size: number): string {
  return `${String(size)}×${String(size)}`;
}

/** "5½-point handicap", or "no handicap". */
export function formatHandicap(halfPoints: number): string {
  return halfPoints === 0 ? "no handicap" : `${formatHalfPoints(halfPoints)}-point handicap`;
}

/** "base φ", or `null` for the standard base 2, which goes unsaid. */
export function formatVariantBase(variant: Variant): string | null {
  const base = variantBase(variant);
  return isStandardBase(base) ? null : `base ${baseInfo(base).symbol}`;
}

/** "5×5, 8-point handicap", and ", base φ" under another base. */
export function formatVariant(variant: Variant): string {
  const base = formatVariantBase(variant);
  return `${formatBoardSize(variant.boardSize)}, ${formatHandicap(variant.handicapHalfPoints)}${
    base === null ? "" : `, ${base}`
  }`;
}
