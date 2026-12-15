import type { Player, Square } from "@poe2/rules";

import type { CandidatePlacementGroup } from "../../board/engine-candidate.ts";
import { winRateLead, type EngineUnit } from "../../board/engine-evaluation.ts";

export interface EngineCandidateLine {
  readonly rank: number;
  readonly move: Square;
  readonly equivalentMoves: readonly Square[];
  /**
   * Signed half-points normalized to Player 1; null with MCTS's net, which
   * gives chances of winning rather than margins.
   */
  readonly evaluationHalfPoints: number | null;
  readonly principalVariation: readonly Square[];
  /** The evaluation is the result of perfect play, not an estimate. */
  readonly exact: boolean;
  /** MCTS only: Player 1's share of the simulations' results through this move, 0 to 1, a draw counting half. */
  readonly winRate?: number;
  /**
   * MCTS only: the share of the simulations through this move that drew,
   * which only a whole-point handicap allows.
   */
  readonly drawRate?: number;
  /** MCTS only: the simulations through this move. */
  readonly visits?: number;
}

export interface EngineAnalysisReport {
  readonly bestMove: Square;
  /** The first line's `evaluationHalfPoints`. */
  readonly evaluationHalfPoints: number | null;
  /** Minimax's last full depth; with MCTS, its simulations' average depth in the tree. */
  readonly completedDepth: number;
  /** MCTS only: the deepest any simulation went in the tree. */
  readonly selectiveDepth?: number;
  /** With MCTS, the root's simulations, those carried over from the search before included. */
  readonly nodes: number;
  readonly principalVariation: readonly Square[];
  /** The first line's `exact`. */
  readonly exact: boolean;
  /** MCTS only: the first line's `winRate`. */
  readonly winRate?: number;
  /** MCTS only: the first line's `drawRate`. */
  readonly drawRate?: number;
  /** Engine-ranked root alternatives. The top-level fields alias the first line. */
  readonly lines: readonly [EngineCandidateLine, ...EngineCandidateLine[]];
  readonly engineVersion: string;
  readonly apiVersion: number;
}

/** Engine-neutral UI state produced by the browser Worker boundary. */
export type EngineAnalysisState =
  | { readonly status: "unavailable" }
  | { readonly status: "terminal" }
  | { readonly status: "idle" }
  | { readonly status: "loading" }
  | {
      readonly status: "analyzing";
      /** Latest fully completed depth for the active request. */
      readonly progress: EngineAnalysisReport | null;
      /** Last final result, retained until the active request completes its first depth. */
      readonly previous: EngineAnalysisReport | null;
      /** Average live search throughput through the latest completed depth. */
      readonly nodesPerSecond: number | null;
    }
  | {
      readonly status: "ready";
      readonly report: EngineAnalysisReport;
      /**
       * The average throughput of the search that found the report; absent
       * when it came from the cache or was too short to measure.
       */
      readonly nodesPerSecond?: number;
    }
  | {
      readonly status: "error";
      readonly message: string;
      readonly previous: EngineAnalysisReport | null;
    };

export const ENGINE_UNAVAILABLE: EngineAnalysisState = { status: "unavailable" };

export function visibleEngineReport(state: EngineAnalysisState): EngineAnalysisReport | null {
  if (state.status === "ready") {
    return state.report;
  }
  if (state.status === "analyzing") {
    return state.progress ?? state.previous;
  }
  if (state.status === "error") {
    return state.previous;
  }
  return null;
}

/** Which lines to show: up to `count`, and with a share, as a fraction of MCTS's simulations, those with that much. */
export interface ShownLines {
  readonly count: number;
  readonly share: number | null;
}

/**
 * The report with only the lines to show: its first `count`, and with a
 * share, of those only the ones MCTS gave at least that share of its
 * simulations, the root's visits. The first, its most visited, always stays,
 * as does a line without visits, from minimax or a solved board.
 */
export function linesShown(
  report: EngineAnalysisReport,
  { count, share }: ShownLines,
): EngineAnalysisReport {
  const [first, ...rest] = report.lines;
  const kept = rest
    .slice(0, Math.max(0, count - 1))
    .filter(
      (line) => share === null || line.visits === undefined || line.visits >= share * report.nodes,
    );
  return kept.length === rest.length ? report : { ...report, lines: [first, ...kept] };
}

/**
 * The state with each of its reports cut to the lines to show, or the same
 * state when none loses one.
 */
export function engineStateLinesShown(
  state: EngineAnalysisState,
  shown: ShownLines,
): EngineAnalysisState {
  const cut = (report: EngineAnalysisReport | null): EngineAnalysisReport | null =>
    report === null ? null : linesShown(report, shown);
  if (state.status === "ready") {
    const report = linesShown(state.report, shown);
    return report === state.report ? state : { ...state, report };
  }
  if (state.status === "analyzing") {
    const progress = cut(state.progress);
    const previous = cut(state.previous);
    return progress === state.progress && previous === state.previous
      ? state
      : { ...state, progress, previous };
  }
  if (state.status === "error") {
    const previous = cut(state.previous);
    return previous === state.previous ? state : { ...state, previous };
  }
  return state;
}

/**
 * What a report's values count: MCTS reports a win rate for each move, and
 * minimax, or a solved board, a margin.
 */
export function reportUnit(report: EngineAnalysisReport): EngineUnit {
  return report.winRate === undefined ? "halfPoints" : "winRate";
}

/**
 * A move's value in `unit`, signed for Player 1, or null when the line was
 * searched the other way: an MCTS line has no margin worth showing, and a
 * minimax line no win rate.
 */
export function lineValue(
  line: Pick<EngineCandidateLine, "evaluationHalfPoints" | "winRate">,
  unit: EngineUnit,
): number | null {
  if (unit === "winRate") {
    return line.winRate === undefined ? null : winRateLead(line.winRate);
  }
  return line.winRate === undefined ? line.evaluationHalfPoints : null;
}

/** The position's value in `unit`: its first line's. */
export function reportValue(report: EngineAnalysisReport, unit: EngineUnit): number | null {
  return lineValue(report, unit);
}

/**
 * Which of two reports on one position to keep: an exact one over an
 * estimate, else the one that searched more, else the newer, which on the 5×5
 * board carries the longer best line. Of a minimax and an MCTS report, whose
 * counts are not comparable, the newer.
 */
export function betterEngineReport(
  current: EngineAnalysisReport | undefined,
  candidate: EngineAnalysisReport,
): EngineAnalysisReport {
  if (current === undefined || reportUnit(current) !== reportUnit(candidate)) {
    return candidate;
  }
  if (current.exact !== candidate.exact) {
    return candidate.exact ? candidate : current;
  }
  return candidate.nodes >= current.nodes ? candidate : current;
}

export function isEngineAnalysisBusy(state: EngineAnalysisState): boolean {
  return state.status === "loading" || state.status === "analyzing";
}

export function candidateLineAt(report: EngineAnalysisReport, rank: number): EngineCandidateLine {
  return report.lines.find((line) => line.rank === rank) ?? report.lines[0];
}

/** What a line gives up against the best, in the report's unit. */
export function candidateLoss(
  report: EngineAnalysisReport,
  line: EngineCandidateLine,
  rootPlayer: Player,
): number {
  const unit = reportUnit(report);
  const best = lineValue(report.lines[0], unit) ?? 0;
  const value = lineValue(line, unit) ?? best;
  const raw = rootPlayer === 1 ? best - value : value - best;
  return Math.max(0, raw);
}

export function candidatePlacementGroups(
  report: EngineAnalysisReport | null,
): readonly CandidatePlacementGroup[] {
  return (
    report?.lines.map((line) => ({
      rank: line.rank,
      squares: line.equivalentMoves,
      ...(line.evaluationHalfPoints === null
        ? {}
        : { evaluationHalfPoints: line.evaluationHalfPoints }),
      ...(line.winRate === undefined ? {} : { winRate: line.winRate }),
      ...(line.visits === undefined ? {} : { visits: line.visits }),
    })) ?? []
  );
}
