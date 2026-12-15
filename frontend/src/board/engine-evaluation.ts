import type { Player } from "@poe2/rules";

import { formatHalfPoints } from "./half-points.ts";

/**
 * What an engine's values count. Minimax's are the final margin in half
 * points. MCTS's are win rates, kept as the lead in percentage points over an
 * even game, so a 62% chance for Player 1 is +12 and for Player 2 is −12. Both
 * are signed for Player 1, so the same strips and colours serve.
 */
export type EngineUnit = "halfPoints" | "winRate";

/** Player 1's share of wins, from 0 to 1, as a lead over an even game. */
export function winRateLead(winRate: number): number {
  return (winRate - 0.5) * 100;
}

/** A value signed for Player 1, as `viewer` sees it: plus is good for them. */
export function valueFor(value: number, viewer: Player): number {
  return viewer === 1 ? value : -value;
}

/**
 * `viewer`'s chance of winning, in whole percent, at most two digits: 1 to 99,
 * or 0 and 100 only when the game is decided.
 */
export function winChance(lead: number, viewer: Player = 1): number {
  const chance = 50 + valueFor(lead, viewer);
  if (chance >= 100) {
    return 100;
  }
  if (chance <= 0) {
    return 0;
  }
  return Math.min(99, Math.max(1, Math.round(chance)));
}

export interface WinDrawLoss {
  readonly win: number;
  readonly draw: number;
  readonly loss: number;
}

/**
 * `viewer`'s wins, draws and losses, each a share from 0 to 1, from Player 1's
 * win rate, in which a draw counts half, and the share that drew.
 */
export function winDrawLoss(winRate: number, drawRate: number, viewer: Player): WinDrawLoss {
  const playerOneWins = Math.max(0, winRate - drawRate / 2);
  const playerOneLosses = Math.max(0, 1 - winRate - drawRate / 2);
  return viewer === 1
    ? { win: playerOneWins, draw: drawRate, loss: playerOneLosses }
    : { win: playerOneLosses, draw: drawRate, loss: playerOneWins };
}

/** A share in whole percent: "58%", and "<1%" or ">99%" rather than a rounded 0 or 100. */
export function formatShare(share: number): string {
  const percent = share * 100;
  if (percent > 0 && percent < 0.5) {
    return "<1%";
  }
  if (percent < 100 && percent >= 99.5) {
    return ">99%";
  }
  return `${String(Math.round(percent))}%`;
}

/** A finished game's value: its margin, or a certain win, loss or draw. */
export function terminalValue(marginHalfPoints: number, unit: EngineUnit): number {
  return unit === "winRate" ? Math.sign(marginHalfPoints) * 50 : marginHalfPoints;
}

/**
 * A value signed for Player 1, written for `viewer`: "+2" in half points when
 * they lead by a point, "62%" as their chance of winning.
 */
export function formatEngineValue(value: number, unit: EngineUnit, viewer: Player = 1): string {
  return unit === "winRate"
    ? `${String(winChance(value, viewer))}%`
    : formatEngineEvaluation(valueFor(value, viewer));
}

/** What a move gives up: "½" in half points, "4%" of a chance to win. */
export function formatEngineLoss(loss: number, unit: EngineUnit): string {
  return unit === "winRate" ? `${String(Math.round(loss))}%` : formatHalfPoints(loss);
}

/** "+2" or "−½": a signed value in half points, as given. */
export function formatEngineEvaluation(evaluationHalfPoints: number): string {
  if (evaluationHalfPoints === 0) {
    return "0";
  }

  const sign = evaluationHalfPoints > 0 ? "+" : "−";
  return `${sign}${formatHalfPoints(evaluationHalfPoints)}`;
}

export function engineEvaluationToneClass(evaluationHalfPoints: number): string {
  return evaluationHalfPoints > 0
    ? "text-pen-1-text"
    : evaluationHalfPoints < 0
      ? "text-pen-2-text"
      : "text-ink";
}

export function engineEvaluationValueText(
  evaluations: readonly (number | null)[],
  currentPly: number,
  finalPly: number,
  unit: EngineUnit = "halfPoints",
  viewer: Player = 1,
): string {
  const evaluation = evaluations[currentPly] ?? null;
  const standing =
    evaluation === null
      ? "engine evaluation not available"
      : describeEvaluation(evaluation, unit, viewer);
  return `Ply ${String(currentPly)} of ${String(finalPly)}, ${standing}`;
}

export function describeEngineEvaluations(
  evaluations: readonly (number | null)[],
  currentPly: number,
  finalPly: number,
  unit: EngineUnit = "halfPoints",
  viewer: Player = 1,
): string {
  const count = evaluations.slice(0, finalPly + 1).filter(isEvaluation).length;
  const position = engineEvaluationValueText(evaluations, currentPly, finalPly, unit, viewer);
  return `Engine evaluation after each move. ${position}. ${String(count)} of ${String(
    finalPly + 1,
  )} positions analyzed.`;
}

/** "engine expected result 38% for blue"; "engine evaluation +2 for orange, advantage orange". */
function describeEvaluation(evaluation: number, unit: EngineUnit, viewer: Player): string {
  if (evaluation === 0) {
    return unit === "winRate"
      ? "engine expected result 50%, an even position"
      : "engine evaluation 0, an even position";
  }
  const viewerSide = sideName(viewer);
  if (unit === "winRate") {
    return `engine expected result ${formatEngineValue(evaluation, unit, viewer)} for ${viewerSide}`;
  }
  // Values for Player 1 have always read this way; another viewer is named.
  const forViewer = viewer === 1 ? "" : ` for ${viewerSide}`;
  return `engine evaluation ${formatEngineValue(evaluation, unit, viewer)}${forViewer}, advantage ${sideName(
    evaluation > 0 ? 1 : 2,
  )}`;
}

function sideName(player: Player): string {
  return player === 1 ? "blue" : "orange";
}

function isEvaluation(value: number | null): value is number {
  return value !== null;
}
