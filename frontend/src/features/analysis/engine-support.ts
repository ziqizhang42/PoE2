import { supportedBoardSizes, type BoardSize } from "@poe2/engine-wasm";
import type { Variant } from "@poe2/rules";

/** The largest head start the engine takes, in half-points. */
const ENGINE_MAX_HANDICAP_HALF_POINTS = 1_000;

export function isEngineBoardSize(size: number): size is BoardSize {
  return (supportedBoardSizes as readonly number[]).includes(size);
}

/**
 * Whether the engine can search games under `variant`: a board it plays and a
 * handicap it takes. Its evaluations include the handicap, so a game it cannot
 * play gets no engine rather than a figure adjusted here.
 */
export function engineSupports(variant: Variant): boolean {
  return (
    isEngineBoardSize(variant.boardSize) &&
    Number.isInteger(variant.handicapHalfPoints) &&
    variant.handicapHalfPoints >= 0 &&
    variant.handicapHalfPoints <= ENGINE_MAX_HANDICAP_HALF_POINTS
  );
}

/** "3×3, 5×5 and 7×7". */
function listBoardSizes(sizes: readonly number[]): string {
  const names = sizes.map((size) => `${String(size)}×${String(size)}`);
  const last = names.pop();
  return names.length === 0 ? (last ?? "") : `${names.join(", ")} and ${String(last)}`;
}

/** Shown in place of engine results on a board the engine does not play. */
export const ENGINE_UNSUPPORTED_MESSAGE = `The engine plays only the ${listBoardSizes(
  supportedBoardSizes,
)} boards, so it cannot analyze this board.`;
