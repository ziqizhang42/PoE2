import { describe, expect, it } from "vitest";

import type { AnalysisSuccess } from "@poe2/engine-wasm";
import { parseSquare, STANDARD_VARIANT, type Square } from "@poe2/rules";

import { engineSuccess, TEST_ENGINE_API_VERSION, TEST_ENGINE_VERSION } from "../../test/engine.ts";
import {
  encodeEngineMoves,
  engineAnalysisReport,
  engineAnalysisRequest,
} from "./engine-analysis-adapter.ts";

function square(notation: string): Square {
  const parsed = parseSquare(notation);
  if (parsed === null) {
    throw new RangeError(notation);
  }
  return parsed;
}

describe("engine analysis adapter", () => {
  it("encodes the position and selected Multi-PV budget for the package API", () => {
    const moves = encodeEngineMoves([square("d4"), square("a1")]);

    expect(
      engineAnalysisRequest(STANDARD_VARIANT, moves, {
        candidateCount: 3,
        limit: { kind: "time", timeMs: 20_000 },
      }),
    ).toEqual({
      moves: ["d4", "a1"],
      searchTimeMs: 20_000,
      multiPv: 3,
    });
  });

  it("stops a node-limited search at its count, or at the longest time on a slow device", () => {
    expect(
      engineAnalysisRequest(STANDARD_VARIANT, [], {
        candidateCount: 2,
        limit: { kind: "nodes", nodes: 3_000_000 },
      }),
    ).toEqual({
      moves: [],
      searchTimeMs: 43_200_000,
      maxNodes: 3_000_000,
      multiPv: 2,
    });
  });

  it("keeps an MCTS line's win rate and playouts, and the first line's win rate for the position", () => {
    const success: AnalysisSuccess = {
      ...engineSuccess("d4", 9),
      lines: [{ ...engineSuccess("d4", 9).lines[0]!, winRate: 0.62, visits: 850_000 }],
    };

    const report = engineAnalysisReport(success, 7);
    expect(report.winRate).toBe(0.62);
    expect(report.lines[0]).toMatchObject({ winRate: 0.62, visits: 850_000 });
    expect(engineAnalysisReport(engineSuccess("d4", 9), 7)).not.toHaveProperty("winRate");
  });

  it("keeps MCTS's deepest playout and its draws, and leaves minimax without them", () => {
    const first = engineSuccess("d4", 9).lines[0]!;
    const success: AnalysisSuccess = {
      ...engineSuccess("d4", 9, { completedDepth: 3 }),
      selectiveDepth: 7,
      lines: [{ ...first, winRate: 0.6, drawRate: 0.1, visits: 40_000 }],
    };

    const report = engineAnalysisReport(success, 7);
    expect(report).toMatchObject({ completedDepth: 3, selectiveDepth: 7, drawRate: 0.1 });
    expect(report.lines[0]).toMatchObject({ drawRate: 0.1 });
    const minimax = engineAnalysisReport(engineSuccess("d4", 9), 7);
    expect(minimax).not.toHaveProperty("selectiveDepth");
    expect(minimax).not.toHaveProperty("drawRate");
  });

  it("names the board and handicap only where they differ from the standard game", () => {
    const settings = { candidateCount: 1, limit: { kind: "time", timeMs: 1_000 } } as const;

    expect(
      engineAnalysisRequest({ boardSize: 5, handicapHalfPoints: 16 }, ["c3"], settings),
    ).toEqual({
      moves: ["c3"],
      searchTimeMs: 1_000,
      multiPv: 1,
      boardSize: 5,
      handicapHalfPoints: 16,
    });
    expect(engineAnalysisRequest({ boardSize: 7, handicapHalfPoints: 0 }, [], settings)).toEqual({
      moves: [],
      searchTimeMs: 1_000,
      multiPv: 1,
      handicapHalfPoints: 0,
    });
    expect(() =>
      engineAnalysisRequest({ boardSize: 9, handicapHalfPoints: 11 }, [], settings),
    ).toThrow(/9×9/u);
  });

  it("names the standard handicap on a smaller board, whose own default differs", () => {
    const settings = { candidateCount: 5, limit: { kind: "time", timeMs: 1_000 } } as const;

    expect(
      engineAnalysisRequest({ boardSize: 3, handicapHalfPoints: 11 }, ["b2"], settings),
    ).toEqual({
      moves: ["b2"],
      searchTimeMs: 1_000,
      multiPv: 5,
      boardSize: 3,
      handicapHalfPoints: 11,
    });
    expect(
      engineAnalysisRequest({ boardSize: 5, handicapHalfPoints: 11 }, [], settings),
    ).toMatchObject({ boardSize: 5, handicapHalfPoints: 11 });
  });

  it("converts ranked engine strings into engine-neutral board coordinates", () => {
    const success: AnalysisSuccess = {
      ...engineSuccess("d4", -7),
      principalVariation: ["d4", "c3"],
      lines: [
        {
          rank: 1,
          move: "d4",
          equivalentMoves: ["d4", "e4"],
          evaluationHalfPoints: -7,
          principalVariation: ["d4", "c3"],
          exact: false,
        },
        {
          rank: 2,
          move: "c4",
          equivalentMoves: ["c4"],
          evaluationHalfPoints: -3,
          principalVariation: ["c4"],
          exact: false,
        },
      ],
    };

    expect(engineAnalysisReport(success, 7)).toMatchObject({
      bestMove: square("d4"),
      evaluationHalfPoints: -7,
      principalVariation: [square("d4"), square("c3")],
      lines: [
        { rank: 1, move: square("d4"), equivalentMoves: [square("d4"), square("e4")] },
        { rank: 2, move: square("c4") },
      ],
      exact: false,
      engineVersion: TEST_ENGINE_VERSION,
      apiVersion: TEST_ENGINE_API_VERSION,
    });
  });

  it("carries the engine's exact flag, and reads squares on the board searched", () => {
    const solved = engineSuccess("c3", 16, { exact: true, principalVariation: ["c3", "e5"] });

    expect(engineAnalysisReport(solved, 5)).toMatchObject({
      exact: true,
      principalVariation: [square("c3"), square("e5")],
      lines: [{ exact: true }],
    });
    expect(() => engineAnalysisReport(engineSuccess("f1", 0, { exact: true }), 5)).toThrow(
      /invalid square: f1/u,
    );
  });

  it("rejects malformed successful responses at the Worker boundary", () => {
    expect(() => engineAnalysisReport({ ...engineSuccess(), lines: [] }, 7)).toThrow(
      /without a candidate line/u,
    );
    expect(() => engineAnalysisReport({ ...engineSuccess(), bestMove: "z9" as never }, 7)).toThrow(
      /invalid square/u,
    );
  });
});
