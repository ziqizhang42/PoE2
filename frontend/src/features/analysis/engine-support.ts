import { supportedBoardSizes, type BoardSize } from "@poe2/engine-wasm";
import { isStandardBase, variantBase, type Variant } from "@poe2/rules";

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

/** Shown in place of engine results on a board the engine does not play. */
export const ENGINE_UNSUPPORTED_MESSAGE = "The engine cannot analyze this board or base.";
