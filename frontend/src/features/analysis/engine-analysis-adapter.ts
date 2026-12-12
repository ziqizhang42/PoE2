import type {
  AnalysisError,
  AnalysisRequest,
  AnalysisSuccess,
  BoardSize,
  Move,
} from "@poe2/engine-wasm";
import {
  BOARD_SIZE,
  formatSquare,
  isStandardVariant,
  parseSquare,
  type Square,
  type Variant,
} from "@poe2/rules";

import {
  MAX_ANALYSIS_TIME_MS,
  type AnalysisLimit,
  type PositionAnalysisSettings,
} from "./analysis-settings.ts";
import type { EngineAnalysisReport, EngineCandidateLine } from "./engine-analysis.ts";
import { isEngineBoardSize } from "./engine-support.ts";

export function encodeEngineMoves(moves: readonly Square[]): readonly Move[] {
  return moves.map((move) => formatSquare(move) as Move);
}

/**
 * The engine's default board is the standard one, so a 7×7 request leaves the
 * board out. Its default handicap depends on the board and has changed between
 * releases, so only the standard game leaves the handicap out: the request then
 * reads the same to every engine version.
 */
export function engineAnalysisRequest(
  variant: Variant,
  moves: readonly Move[],
  settings: PositionAnalysisSettings,
): AnalysisRequest {
  return {
    moves,
    ...engineLimitFields(settings.limit),
    multiPv: settings.candidateCount,
    ...engineVariantFields(variant),
  };
}

/**
 * A node limit still needs a time: the longest the settings offer, so that a
 * slow device stops in the end.
 */
function engineLimitFields(
  limit: AnalysisLimit,
): Pick<AnalysisRequest, "searchTimeMs" | "maxNodes"> {
  return limit.kind === "time"
    ? { searchTimeMs: limit.timeMs }
    : { searchTimeMs: MAX_ANALYSIS_TIME_MS, maxNodes: limit.nodes };
}

/** The board and handicap of a request, named as `engineAnalysisRequest` names them. */
export function engineVariantFields(
  variant: Variant,
): Pick<AnalysisRequest, "boardSize" | "handicapHalfPoints"> {
  return {
    ...(variant.boardSize === BOARD_SIZE ? {} : { boardSize: engineBoardSize(variant.boardSize) }),
    ...(isStandardVariant(variant) ? {} : { handicapHalfPoints: variant.handicapHalfPoints }),
  };
}

/** Reads a search of a `boardSize` board, refusing any square off it. */
export function engineAnalysisReport(
  success: AnalysisSuccess,
  boardSize: number,
): EngineAnalysisReport {
  const engineSquare = (move: Move): Square => {
    const square = parseSquare(move, boardSize);
    if (square === null) {
      throw new TypeError(`The engine returned an invalid square: ${move}`);
    }
    return square;
  };
  const lines = success.lines.map((line): EngineCandidateLine => ({
    rank: line.rank,
    move: engineSquare(line.move),
    equivalentMoves: line.equivalentMoves.map(engineSquare),
    evaluationHalfPoints: line.evaluationHalfPoints,
    principalVariation: line.principalVariation.map(engineSquare),
    exact: line.exact,
    ...(line.winRate === undefined ? {} : { winRate: line.winRate }),
    ...(line.drawRate === undefined ? {} : { drawRate: line.drawRate }),
    ...(line.visits === undefined ? {} : { visits: line.visits }),
  }));
  const first = lines[0];
  if (first === undefined) {
    throw new TypeError("The engine returned a successful search without a candidate line.");
  }

  return {
    bestMove: engineSquare(success.bestMove),
    evaluationHalfPoints: success.evaluationHalfPoints,
    completedDepth: success.completedDepth,
    ...(success.selectiveDepth === undefined ? {} : { selectiveDepth: success.selectiveDepth }),
    nodes: success.nodes,
    principalVariation: success.principalVariation.map(engineSquare),
    exact: success.exact,
    ...(first.winRate === undefined ? {} : { winRate: first.winRate }),
    ...(first.drawRate === undefined ? {} : { drawRate: first.drawRate }),
    lines: [first, ...lines.slice(1)],
    engineVersion: success.engineVersion,
    apiVersion: success.apiVersion,
  };
}

export function engineAnalysisError(error: AnalysisError): string {
  const message = error.message.trim();
  return message.length > 0 ? message : `The engine rejected the search (${error.code}).`;
}

export function invalidEngineResponse(error: unknown): string {
  return error instanceof Error && error.message.length > 0
    ? `The engine returned an invalid response: ${error.message}`
    : "The engine returned an invalid response.";
}

function engineBoardSize(size: number): BoardSize {
  if (isEngineBoardSize(size)) {
    return size;
  }
  throw new RangeError(`The engine cannot analyze a ${String(size)}×${String(size)} board.`);
}
