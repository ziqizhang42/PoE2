import { supportedBoardSizes, type BoardSize } from "@poe2/engine-wasm";
import { formatBase, isStandardBase, variantBase, type Variant } from "@poe2/rules";

import { formatBoardSize } from "../variant.ts";

/** The largest handicap the engine takes, in half-points. */
const ENGINE_MAX_HANDICAP_HALF_POINTS = 1_000;

export function isEngineBoardSize(size: number): size is BoardSize {
  return (supportedBoardSizes as readonly number[]).includes(size);
}

/**
 * Whether the engine can search games under `variant`: a board it plays, a
 * handicap it takes, and the standard base, the only one it scores. Its
 * evaluations include the handicap, so a game it cannot play gets no engine
 * rather than a figure adjusted here.
 */
export function engineSupports(variant: Variant): boolean {
  return (
    isEngineBoardSize(variant.boardSize) &&
    isStandardBase(variantBase(variant)) &&
    Number.isInteger(variant.handicapHalfPoints) &&
    variant.handicapHalfPoints >= 0 &&
    variant.handicapHalfPoints <= ENGINE_MAX_HANDICAP_HALF_POINTS
  );
}

/**
 * Shown in place of engine results on a board the engine does not play,
 * saying what keeps it off: "The engine plays only 3×3, 5×5 and 7×7, so it is
 * off on 9×9."
 */
export function engineUnsupportedMessage(variant: Variant): string {
  if (!isEngineBoardSize(variant.boardSize)) {
    return `The engine plays only ${engineBoardSizes()}, so it is off on ${formatBoardSize(variant.boardSize)}.`;
  }
  const base = variantBase(variant);
  if (!isStandardBase(base)) {
    return `The engine scores only base 2, so it is off under base ${formatBase(base)}.`;
  }
  return "The engine cannot analyze this handicap.";
}

/** "3×3, 5×5 and 7×7". */
function engineBoardSizes(): string {
  const sizes = supportedBoardSizes.map(formatBoardSize);
  const last = sizes.at(-1) ?? "";
  return sizes.length < 2 ? last : `${sizes.slice(0, -1).join(", ")} and ${last}`;
}

/** Shown in place of engine results when the board itself is not known. */
export const ENGINE_UNSUPPORTED_MESSAGE = "The engine cannot analyze this board or base.";
