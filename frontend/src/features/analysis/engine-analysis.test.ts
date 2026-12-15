import { describe, expect, it } from "vitest";

import { TEST_ENGINE_API_VERSION, TEST_ENGINE_VERSION } from "../../test/engine.ts";
import {
  type EngineAnalysisReport,
  type EngineCandidateLine,
  engineStateWithShare,
  linesWithShare,
} from "./engine-analysis.ts";

function line(rank: number, visits?: number): EngineCandidateLine {
  const move = { row: rank, col: rank };
  return {
    rank,
    move,
    equivalentMoves: [move],
    evaluationHalfPoints: visits === undefined ? 2 - rank : null,
    principalVariation: [move],
    exact: false,
    ...(visits === undefined ? {} : { winRate: 0.6, visits }),
  };
}

function report(nodes: number, lines: readonly EngineCandidateLine[]): EngineAnalysisReport {
  const [first, ...rest] = lines;
  if (first === undefined) {
    throw new Error("A report has a line.");
  }
  return {
    bestMove: first.move,
    evaluationHalfPoints: first.evaluationHalfPoints,
    completedDepth: 3,
    nodes,
    principalVariation: first.principalVariation,
    exact: false,
    ...(first.winRate === undefined ? {} : { winRate: first.winRate }),
    lines: [first, ...rest],
    engineVersion: TEST_ENGINE_VERSION,
    apiVersion: TEST_ENGINE_API_VERSION,
  };
}

// A move after MCTS's twentieth: 62.7% on its best, then four at about 3.5%.
const MCTS = report(100_000, [
  line(1, 62_700),
  line(2, 3_900),
  line(3, 1_000),
  line(4, 999),
  line(5, 50),
]);

describe("MCTS's lines by share", () => {
  it("keeps only the moves with at least the share of the simulations", () => {
    expect(linesWithShare(MCTS, 0.03).lines.map((kept) => kept.rank)).toEqual([1, 2]);
    expect(linesWithShare(MCTS, 0.01).lines.map((kept) => kept.rank)).toEqual([1, 2, 3]);
    expect(linesWithShare(MCTS, 0.0005).lines.map((kept) => kept.rank)).toEqual([1, 2, 3, 4, 5]);
  });

  it("always keeps the most visited move, and every line without simulations", () => {
    const thin = report(100_000, [line(1, 900), line(2, 800)]);
    expect(linesWithShare(thin, 0.03).lines.map((kept) => kept.rank)).toEqual([1]);

    // Minimax's lines, and a solved board's, carry no simulations to weigh.
    const minimax = report(1_000_000, [line(1), line(2), line(3)]);
    expect(linesWithShare(minimax, 0.03)).toBe(minimax);
  });

  it("cuts every report a state holds, and leaves a state that loses nothing as it is", () => {
    const ready = { status: "ready", report: MCTS } as const;
    expect(engineStateWithShare(ready, null)).toBe(ready);
    expect(engineStateWithShare(ready, 0.0001)).toBe(ready);
    expect(engineStateWithShare(ready, 0.03)).toEqual({
      status: "ready",
      report: linesWithShare(MCTS, 0.03),
    });

    const analyzing = {
      status: "analyzing",
      progress: MCTS,
      previous: null,
      nodesPerSecond: null,
    } as const;
    const cut = engineStateWithShare(analyzing, 0.01);
    expect(cut.status === "analyzing" ? cut.progress?.lines : null).toHaveLength(3);

    const failed = { status: "error", message: "lost", previous: MCTS } as const;
    const kept = engineStateWithShare(failed, 0.03);
    expect(kept.status === "error" ? kept.previous?.lines : null).toHaveLength(2);

    const idle = { status: "idle" } as const;
    expect(engineStateWithShare(idle, 0.03)).toBe(idle);
  });
});
