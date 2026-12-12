import type { Square } from "@poe2/rules";

import { sameSquare } from "./board-model.ts";

/**
 * How the engine's candidate moves are marked on the board: a numbered badge
 * in the square's corner, or a translucent tint over the whole square with the
 * number in its middle, laid over the square's gain.
 */
export type CandidateMarks = "corner" | "square";

export const CANDIDATE_MARKS: readonly CandidateMarks[] = ["corner", "square"];

export const DEFAULT_CANDIDATE_MARKS: CandidateMarks = "corner";

export interface CandidatePlacementGroup {
  readonly rank: number;
  readonly squares: readonly Square[];
}

/** Works on a board of any size. */
export function candidateRankAt(
  groups: readonly CandidatePlacementGroup[],
  square: Square,
): number | null {
  for (const group of groups) {
    if (group.squares.some((candidate) => sameSquare(candidate, square))) {
      return group.rank;
    }
  }
  return null;
}
