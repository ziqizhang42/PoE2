import type {
  AnalysisFailure,
  AnalysisLine,
  AnalysisRequest,
  AnalysisSuccess,
} from "@poe2/engine-wasm";

/*
 * The engine contract this site is written to: the installed package's, plus
 * what engine 0.7.0 adds. A request may name a board size and a handicap, and
 * every evaluation says whether it is exact. Once 0.7.0 is installed these are
 * the package's own types and this file goes.
 */

export type EngineBoardSize = 5 | 7;

export interface EngineRequest extends AnalysisRequest {
  /** The engine takes 7 when it is left out. */
  readonly boardSize?: EngineBoardSize;
  /** Player 2's head start; the engine takes 11 when it is left out. */
  readonly handicapHalfPoints?: number;
}

export interface EngineLine extends AnalysisLine {
  /** Whether the evaluation is the result of perfect play. */
  readonly exact?: boolean;
}

export interface EngineSuccess extends Omit<AnalysisSuccess, "lines"> {
  readonly lines: readonly EngineLine[];
  /** The first line's `exact`. */
  readonly exact?: boolean;
}

export type EngineResponse = EngineSuccess | AnalysisFailure;
