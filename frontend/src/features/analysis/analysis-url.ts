import {
  BOARD_SIZE,
  cellCount,
  formatSquare,
  isValidBoardSize,
  isValidHandicap,
  parseSquare,
  replay,
  STANDARD_VARIANT,
  type Square,
  type Variant,
} from "@poe2/rules";

import { ANALYSIS_PATH } from "../../app/routes.ts";
import { formatBoardSize, startingHandicap } from "../variant.ts";

export const ANALYSIS_MOVES_PARAMETER = "moves";
export const ANALYSIS_SIZE_PARAMETER = "size";
/** Player 2's head start in points, with `.5` for a half: `handicap=5.5`. */
export const ANALYSIS_HANDICAP_PARAMETER = "handicap";

/**
 * Every failure still names the board to open empty: the one the link asked
 * for when that much of it could be read, or else the standard one.
 */
export type AnalysisUrlResult =
  | { readonly ok: true; readonly variant: Variant; readonly moves: readonly Square[] }
  | { readonly ok: false; readonly variant: Variant; readonly message: string };

/**
 * A compact, readable URL for a legal position reached from the empty board.
 * The standard size, and a size's own starting handicap, are left out.
 */
export function analysisPath(variant: Variant, moves: readonly Square[]): string {
  const parameters: string[] = [];
  if (variant.boardSize !== BOARD_SIZE) {
    parameters.push(`${ANALYSIS_SIZE_PARAMETER}=${String(variant.boardSize)}`);
  }
  if (variant.handicapHalfPoints !== startingHandicap(variant.boardSize)) {
    parameters.push(`${ANALYSIS_HANDICAP_PARAMETER}=${String(variant.handicapHalfPoints / 2)}`);
  }
  if (moves.length > 0) {
    parameters.push(`${ANALYSIS_MOVES_PARAMETER}=${moves.map(formatSquare).join(",")}`);
  }
  return parameters.length === 0 ? ANALYSIS_PATH : `${ANALYSIS_PATH}?${parameters.join("&")}`;
}

type Read<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly message: string };

/** Validates untrusted URL state before it becomes an editable local position. */
export function readAnalysisUrl(search: string): AnalysisUrlResult {
  const parameters = new URLSearchParams(search);

  const size = readSize(parameters.getAll(ANALYSIS_SIZE_PARAMETER));
  if (!size.ok) {
    return { ok: false, variant: STANDARD_VARIANT, message: size.message };
  }
  const handicap = readHandicap(parameters.getAll(ANALYSIS_HANDICAP_PARAMETER), size.value);
  if (!handicap.ok) {
    return {
      ok: false,
      variant: { boardSize: size.value, handicapHalfPoints: startingHandicap(size.value) },
      message: handicap.message,
    };
  }
  const variant: Variant = { boardSize: size.value, handicapHalfPoints: handicap.value };

  const moves = readMoves(parameters.getAll(ANALYSIS_MOVES_PARAMETER), variant);
  return moves.ok
    ? { ok: true, variant, moves: moves.value }
    : { ok: false, variant, message: moves.message };
}

function readSize(values: readonly string[]): Read<number> {
  if (values.length === 0) {
    return { ok: true, value: BOARD_SIZE };
  }
  const size = /^\d{1,2}$/u.test(values[0] ?? "") ? Number(values[0]) : Number.NaN;
  if (values.length > 1 || !isValidBoardSize(size)) {
    return {
      ok: false,
      message: "The position link asks for a board size this site does not play.",
    };
  }
  return { ok: true, value: size };
}

function readHandicap(values: readonly string[], size: number): Read<number> {
  if (values.length === 0) {
    return { ok: true, value: startingHandicap(size) };
  }
  const halfPoints = /^\d{1,2}(?:\.5)?$/u.test(values[0] ?? "")
    ? Number(values[0]) * 2
    : Number.NaN;
  if (values.length > 1 || !isValidHandicap(halfPoints)) {
    return {
      ok: false,
      message: "The position link asks for a handicap this site does not play.",
    };
  }
  return { ok: true, value: halfPoints };
}

function readMoves(values: readonly string[], variant: Variant): Read<readonly Square[]> {
  if (values.length > 1) {
    return { ok: false, message: "The position link contains more than one move history." };
  }

  const encoded = values[0] ?? "";
  if (encoded.length === 0) {
    return { ok: true, value: [] };
  }

  const squares = cellCount(variant.boardSize);
  const tokens = encoded.split(",");
  if (tokens.length > squares) {
    return {
      ok: false,
      message: `The position link contains more than ${String(squares)} moves.`,
    };
  }

  const moves: Square[] = [];
  for (const [index, token] of tokens.entries()) {
    const move = parseSquare(token, variant.boardSize);
    if (move === null) {
      return {
        ok: false,
        message: `Move ${String(index + 1)} in the position link is not a square on the ${formatBoardSize(variant.boardSize)} board.`,
      };
    }
    moves.push(move);
  }

  const rebuilt = replay(moves, variant);
  if (!rebuilt.ok) {
    return {
      ok: false,
      message: `Move ${String(rebuilt.index + 1)} in the position link is not legal (${rebuilt.error}).`,
    };
  }

  return { ok: true, value: moves };
}
