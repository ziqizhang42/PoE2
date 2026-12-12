import { afterEach, describe, expect, it } from "vitest";

import { STANDARD_VARIANT, type Variant } from "@poe2/rules";

import type { EngineAnalysisReport } from "./engine-analysis.ts";
import {
  cacheEngineAnalysisProgress,
  cacheEngineAnalysisResult,
  clearEngineAnalysisCache,
  ENGINE_ANALYSIS_CACHE_TTL_MS,
  readCachedEngineAnalysis,
} from "./engine-analysis-cache.ts";

const FAST = { candidateCount: 1, limit: { kind: "time", timeMs: 1_000 } } as const;
const DEEP = { candidateCount: 1, limit: { kind: "time", timeMs: 20_000 } } as const;
const V = STANDARD_VARIANT;
const FIVE: Variant = { boardSize: 5, handicapHalfPoints: 16 };

afterEach(clearEngineAnalysisCache);

describe("engine analysis cache", () => {
  it("reuses completed searches at the same or shorter budget", () => {
    cacheEngineAnalysisResult(V, [], FAST, report(10_000, 3), 100);

    expect(readCachedEngineAnalysis(V, [], FAST, 101)).toMatchObject({
      report: { nodes: 10_000, evaluationHalfPoints: 3 },
      satisfiesRequest: true,
    });
    expect(readCachedEngineAnalysis(V, [], DEEP, 102)).toMatchObject({
      report: { nodes: 10_000 },
      satisfiesRequest: false,
    });
  });

  it("reuses a search of at least the nodes asked, however it was stopped", () => {
    const fewNodes = { candidateCount: 1, limit: { kind: "nodes", nodes: 10_000 } } as const;
    const manyNodes = { candidateCount: 1, limit: { kind: "nodes", nodes: 1_000_000 } } as const;
    cacheEngineAnalysisResult(V, [], fewNodes, report(10_000, 3), 100);

    expect(readCachedEngineAnalysis(V, [], fewNodes, 101)?.satisfiesRequest).toBe(true);
    expect(readCachedEngineAnalysis(V, [], manyNodes, 102)?.satisfiesRequest).toBe(false);
    // Nodes say nothing about how long a search took.
    expect(readCachedEngineAnalysis(V, [], FAST, 103)?.satisfiesRequest).toBe(false);

    // A timed search counts the nodes it reached.
    cacheEngineAnalysisResult(V, [], FAST, report(2_000_000, 5), 104);
    expect(readCachedEngineAnalysis(V, [], manyNodes, 105)?.satisfiesRequest).toBe(true);
    expect(readCachedEngineAnalysis(V, [], DEEP, 106)?.satisfiesRequest).toBe(false);
  });

  it("keeps the higher-node value even when a later completion searched less", () => {
    cacheEngineAnalysisResult(V, [], FAST, report(10_000, 3), 100);
    cacheEngineAnalysisProgress(V, [], DEEP, report(20_000, -5), 101);
    cacheEngineAnalysisResult(V, [], DEEP, report(15_000, 7), 102);

    expect(readCachedEngineAnalysis(V, [], DEEP, 103)).toMatchObject({
      report: { nodes: 20_000, evaluationHalfPoints: -5 },
      satisfiesRequest: true,
    });
  });

  it.each([
    [
      "engine release",
      { engineVersion: "0.1.0", apiVersion: 1 },
      { engineVersion: "0.2.0", apiVersion: 1 },
    ],
    [
      "engine API",
      { engineVersion: "0.2.0", apiVersion: 1 },
      { engineVersion: "0.2.0", apiVersion: 2 },
    ],
  ])("does not compare or carry budgets across a different %s", (_label, before, after) => {
    cacheEngineAnalysisResult(V, [], DEEP, report(100_000, 9, before), 100);
    cacheEngineAnalysisProgress(V, [], DEEP, report(100, -3, after), 101);

    expect(readCachedEngineAnalysis(V, [], DEEP, 102)).toMatchObject({
      report: { nodes: 100, evaluationHalfPoints: -3, ...after },
      satisfiesRequest: false,
    });
  });

  it("keeps minimax and MCTS results apart, though the position is the same", () => {
    cacheEngineAnalysisResult(V, [], FAST, report(10_000, 3), 100);

    expect(readCachedEngineAnalysis(V, [], { ...FAST, search: "mcts" }, 101)).toBeNull();
    expect(readCachedEngineAnalysis(V, [], { ...FAST, search: "minimax" }, 101)).not.toBeNull();
  });

  it("keeps each board and handicap apart, though the moves read the same", () => {
    cacheEngineAnalysisResult(V, [], FAST, report(10_000, 3), 100);

    expect(readCachedEngineAnalysis(FIVE, [], FAST, 101)).toBeNull();
    expect(readCachedEngineAnalysis({ ...V, handicapHalfPoints: 16 }, [], FAST, 101)).toBeNull();
    expect(readCachedEngineAnalysis(V, [], FAST, 101)).not.toBeNull();
  });

  it("takes an exact result as enough for any time, and above any estimate", () => {
    cacheEngineAnalysisResult(FIVE, [], FAST, report(0, 16, { exact: true }), 100);
    cacheEngineAnalysisProgress(FIVE, [], DEEP, report(90_000, 4), 101);

    expect(readCachedEngineAnalysis(FIVE, [], DEEP, 102)).toMatchObject({
      report: { exact: true, evaluationHalfPoints: 16 },
      satisfiesRequest: true,
    });
  });

  it("lets a finished search replace its own progress report of the same size", () => {
    const short = report(0, 16, { exact: true });
    const full = report(0, 16, { exact: true, line: 25 });
    cacheEngineAnalysisProgress(FIVE, [], FAST, short, 100);
    cacheEngineAnalysisResult(FIVE, [], FAST, full, 101);

    expect(readCachedEngineAnalysis(FIVE, [], FAST, 102)?.report).toBe(full);
  });

  it("forgets an untouched entry after fifteen minutes", () => {
    cacheEngineAnalysisResult(V, [], FAST, report(10_000, 3), 100);

    expect(readCachedEngineAnalysis(V, [], FAST, 100 + ENGINE_ANALYSIS_CACHE_TTL_MS)).toBeNull();
  });
});

function report(
  nodes: number,
  evaluationHalfPoints: number,
  {
    exact = false,
    line = 1,
    ...identity
  }: Partial<Pick<EngineAnalysisReport, "engineVersion" | "apiVersion" | "exact">> & {
    /** How many moves the best line runs to. */
    readonly line?: number;
  } = {},
): EngineAnalysisReport {
  const move = { row: 3, col: 3 };
  return {
    bestMove: move,
    evaluationHalfPoints,
    completedDepth: 5,
    nodes,
    principalVariation: Array.from({ length: line }, () => move),
    exact,
    lines: [
      {
        rank: 1,
        exact,
        move,
        equivalentMoves: [move],
        evaluationHalfPoints,
        principalVariation: [move],
      },
    ],
    engineVersion: "0.2.0",
    apiVersion: 1,
    ...identity,
  };
}
