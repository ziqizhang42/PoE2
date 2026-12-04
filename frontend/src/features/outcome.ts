/** Outcome wording that never attributes the board margin to resignation or timeout. */

import type { GameOutcome } from "@poe2/protocol";
import { marginHalfPoints, type Player, type ScoreByPlayer } from "@poe2/rules";

import { formatHalfPoints } from "../board/half-points.ts";

export function isDecidedOnPoints(outcome: GameOutcome): boolean {
  return outcome.reason === "board_full";
}

/** How the game ended for whoever sat in `seat`. Only a full board can draw. */
export type SeatResult = "won" | "lost" | "drew";

export function resultFor(outcome: GameOutcome, seat: Player): SeatResult {
  return outcome.winner === null ? "drew" : outcome.winner === seat ? "won" : "lost";
}

export function describeMargin(
  outcome: GameOutcome,
  scores: ScoreByPlayer,
  handicapHalfPoints: number,
): string {
  if (outcome.winner === null) {
    return "level after the handicap";
  }
  if (isDecidedOnPoints(outcome)) {
    return `by ${formatHalfPoints(marginHalfPoints(scores, handicapHalfPoints))}`;
  }
  return outcome.reason === "timeout" ? "on time" : "by resignation";
}
