import { isStandardVariant, type Variant } from "@poe2/rules";

/**
 * Whether the engine can search games under `variant`. The release in use
 * knows only the standard board and handicap, and its evaluations include that
 * handicap, so any other game gets no engine rather than a figure adjusted here.
 */
export function engineSupports(variant: Variant): boolean {
  return isStandardVariant(variant);
}

/** Shown in place of engine results on a board the engine does not play. */
export const ENGINE_UNSUPPORTED_MESSAGE =
  "The engine only plays the standard 7×7 game with a 5½-point handicap so far, so it cannot analyze this board.";
