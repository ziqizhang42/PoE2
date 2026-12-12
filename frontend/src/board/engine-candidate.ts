import type { Square } from "@poe2/rules";

import { sameSquare } from "./board-model.ts";

/**
 * How the engine's candidate moves are marked on the board: a numbered badge
 * in the square's corner, or a ghost piece, a see-through disc where the piece
 * would go with the number inside it, laid over the square's gain.
 */
export type CandidateMarks = "corner" | "ghost";

export const CANDIDATE_MARKS: readonly CandidateMarks[] = ["corner", "ghost"];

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
