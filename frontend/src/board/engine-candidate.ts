import type { Square } from "@poe2/rules";

import { sameSquare } from "./board-model.ts";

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
