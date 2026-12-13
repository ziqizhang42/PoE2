import type { Square } from "@poe2/rules";

import { sameSquare } from "./board-model.ts";

/**
 * How the engine's candidate moves are marked on the board: a ghost piece, a
 * see-through disc where the piece would go with the number inside it, laid
 * over the square's gain; or a numbered badge in the square's corner.
 */
export type CandidateMarks = "corner" | "ghost";

export const CANDIDATE_MARKS: readonly CandidateMarks[] = ["ghost", "corner"];

export const DEFAULT_CANDIDATE_MARKS: CandidateMarks = "ghost";

export interface CandidatePlacementGroup {
  readonly rank: number;
  readonly squares: readonly Square[];
  /** The line's evaluation, for Player 1, in half points. */
  readonly evaluationHalfPoints?: number;
  /** MCTS only: Player 1's share of the simulations' results through the move, 0 to 1. */
  readonly winRate?: number;
  /** MCTS only: the simulations through the move. */
  readonly visits?: number;
}

/** The group placing on `square`, on a board of any size. */
export function candidateAt(
  groups: readonly CandidatePlacementGroup[],
  square: Square,
): CandidatePlacementGroup | null {
  return (
    groups.find((group) => group.squares.some((candidate) => sameSquare(candidate, square))) ?? null
  );
}

/** Works on a board of any size. */
export function candidateRankAt(
  groups: readonly CandidatePlacementGroup[],
  square: Square,
): number | null {
  return candidateAt(groups, square)?.rank ?? null;
}
