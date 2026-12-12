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

/**
 * The leading side's chance of winning, in whole percent, at most two digits:
 * 50 to 99, or 100 only when the win is certain.
 */
export function winShare(lead: number): number {
  const share = 50 + Math.abs(lead);
  if (share >= 100) {
    return 100;
  }
  return Math.min(99, Math.round(share));
}

/** A finished game's value: its margin, or a certain win, loss or draw. */
export function terminalValue(marginHalfPoints: number, unit: EngineUnit): number {
  return unit === "winRate" ? Math.sign(marginHalfPoints) * 50 : marginHalfPoints;
}

/** "+2" in half points; "62%" as the leading side's chance of winning. */
export function formatEngineValue(value: number, unit: EngineUnit): string {
  return unit === "winRate" ? `${String(winShare(value))}%` : formatEngineEvaluation(value);
}

/** What a move gives up: "½" in half points, "4%" of a chance to win. */
export function formatEngineLoss(loss: number, unit: EngineUnit): string {
  return unit === "winRate" ? `${String(Math.round(loss))}%` : formatHalfPoints(loss);
}

/** Engine scores are always normalized to the blue side (Player 1). */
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
): string {
  const evaluation = evaluations[currentPly] ?? null;
  const standing =
    evaluation === null ? "engine evaluation not available" : describeEvaluation(evaluation, unit);
  return `Ply ${String(currentPly)} of ${String(finalPly)}, ${standing}`;
}

export function describeEngineEvaluations(
  evaluations: readonly (number | null)[],
  currentPly: number,
  finalPly: number,
  unit: EngineUnit = "halfPoints",
): string {
  const count = evaluations.slice(0, finalPly + 1).filter(isEvaluation).length;
  const position = engineEvaluationValueText(evaluations, currentPly, finalPly, unit);
  return `Engine evaluation after each move. ${position}. ${String(count)} of ${String(
    finalPly + 1,
  )} positions analyzed.`;
}

function describeEvaluation(evaluation: number, unit: EngineUnit): string {
  if (evaluation === 0) {
    return unit === "winRate"
      ? "engine win rate 50%, an even position"
      : "engine evaluation 0, an even position";
  }
  const side = evaluation > 0 ? "blue" : "orange";
  return unit === "winRate"
    ? `engine win rate ${formatEngineValue(evaluation, unit)} for ${side}`
    : `engine evaluation ${formatEngineEvaluation(evaluation)}, advantage ${side}`;
}

function isEvaluation(value: number | null): value is number {
  return value !== null;
}
