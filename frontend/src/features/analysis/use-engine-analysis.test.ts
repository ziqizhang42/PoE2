import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { parseSquare, STANDARD_VARIANT, type Square } from "@poe2/rules";

import { engineSuccess, FakeEngineClient, TEST_ENGINE_VERSION } from "../../test/engine.ts";
import { MAX_ANALYSIS_TIME_MS } from "./analysis-settings.ts";
import { clearEngineAnalysisCache } from "./engine-analysis-cache.ts";
import { DEFAULT_NET } from "./engine-nets.ts";
import { useEngineAnalysis } from "./use-engine-analysis.ts";

function square(notation: string): Square {
  const parsed = parseSquare(notation);
  if (parsed === null) {
    throw new RangeError(notation);
  }
  return parsed;
}

describe("useEngineAnalysis", () => {
  afterEach(clearEngineAnalysisCache);

  it("counts an MCTS search's rate without the simulations it carried over", () => {
    const client = new FakeEngineClient();
    const { result } = renderHook(() =>
      useEngineAnalysis(STANDARD_VARIANT, [square("d4")], client),
    );
    const mcts = (nodes: number) => {
      const success = engineSuccess("a1", 3, { nodes });
      return { ...success, lines: [{ ...success.lines[0]!, winRate: 0.4, visits: nodes }] };
    };

    act(() => {
      result.current.analyze({ candidateCount: 1, limit: { kind: "time", timeMs: 5_000 } });
      client.searches[0]?.callbacks.onStarted();
      // The tree of the search before already held 400,000 simulations.
      client.searches[0]?.callbacks.onProgress(mcts(400_001), 1);
    });
    expect(result.current.state).toMatchObject({ status: "analyzing", nodesPerSecond: null });

    act(() => {
      client.searches[0]?.callbacks.onProgress(mcts(500_001), 501);
    });
    expect(result.current.state).toMatchObject({ status: "analyzing", nodesPerSecond: 200_000 });
  });

  it("streams and commits a Multi-PV position search", () => {
    const client = new FakeEngineClient();
    const { result } = renderHook(() =>
      useEngineAnalysis(STANDARD_VARIANT, [square("d4")], client),
    );

    expect(result.current.state).toEqual({ status: "idle" });
    expect(evaluationsOf(result.current.reports)).toEqual([null, null]);
    act(() => {
      result.current.analyze({ candidateCount: 3, limit: { kind: "time", timeMs: 5_000 } });
    });

    expect(result.current.state).toEqual({ status: "loading" });
    expect(client.searches[0]?.request).toEqual({
      moves: ["d4"],
      searchTimeMs: 5_000,
      multiPv: 3,
      handicapHalfPoints: 14,
    });

    act(() => {
      client.searches[0]?.callbacks.onStarted();
      client.searches[0]?.callbacks.onProgress(
        engineSuccess("a1", 3, { completedDepth: 1, nodes: 10_000 }),
        250,
      );
    });
    expect(result.current.state).toMatchObject({
      status: "analyzing",
      progress: {
        bestMove: square("a1"),
        evaluationHalfPoints: 3,
        completedDepth: 1,
        nodes: 10_000,
      },
      nodesPerSecond: 40_000,
    });
    expect(evaluationsOf(result.current.reports)).toEqual([null, 3]);

    act(() => {
      client.searches[0]?.callbacks.onProgress(
        engineSuccess("a1", 4, { completedDepth: 2, nodes: 30_000 }),
        500,
      );
    });
    expect(result.current.state).toMatchObject({
      status: "analyzing",
      progress: { evaluationHalfPoints: 4, completedDepth: 2, nodes: 30_000 },
      nodesPerSecond: 60_000,
    });

    act(() => {
      client.searches[0]?.callbacks.onResult(engineSuccess("a1", 5, { nodes: 40_000 }), 1_000);
    });
    // The result's rate counts its whole search: 40,000 nodes in a second.
    expect(result.current.state).toMatchObject({
      status: "ready",
      report: {
        bestMove: square("a1"),
        evaluationHalfPoints: 5,
        engineVersion: TEST_ENGINE_VERSION,
      },
      nodesPerSecond: 40_000,
    });
    expect(evaluationsOf(result.current.reports)).toEqual([null, 5]);
  });

  it("terminates a search and keeps its latest completed depth", () => {
    const client = new FakeEngineClient();
    const { result } = renderHook(() => useEngineAnalysis(STANDARD_VARIANT, [], client));

    act(() => {
      result.current.analyze({ candidateCount: 1, limit: { kind: "time", timeMs: 20_000 } });
      client.searches[0]?.callbacks.onStarted();
      client.searches[0]?.callbacks.onProgress(engineSuccess("d4", -1), 250);
      result.current.cancel();
    });

    expect(client.searches[0]?.canceled).toBe(true);
    expect(result.current.state).toMatchObject({
      status: "ready",
      report: { evaluationHalfPoints: -1 },
      nodesPerSecond: 49_380,
    });
  });

  it("finishes a 12-hour maximum search as soon as the engine returns a solution", () => {
    const client = new FakeEngineClient();
    const { result } = renderHook(() => useEngineAnalysis(STANDARD_VARIANT, [], client));

    act(() => {
      result.current.analyze({
        candidateCount: 1,
        limit: { kind: "time", timeMs: MAX_ANALYSIS_TIME_MS },
      });
    });
    expect(client.searches[0]?.request.searchTimeMs).toBe(43_200_000);

    act(() => {
      client.searches[0]?.callbacks.onResult(engineSuccess("d4", 9), 1_000);
    });

    expect(result.current.state).toMatchObject({
      status: "ready",
      report: { evaluationHalfPoints: 9 },
    });
  });

  it("shows a new stream from depth one while retaining a stronger cached result", () => {
    const client = new FakeEngineClient();
    const { result } = renderHook(() => useEngineAnalysis(STANDARD_VARIANT, [], client));

    act(() => {
      result.current.analyze({ candidateCount: 1, limit: { kind: "time", timeMs: 1_000 } });
      client.searches[0]?.callbacks.onResult(
        engineSuccess("d4", 7, { completedDepth: 8, nodes: 50_000 }),
        1_000,
      );
      result.current.analyze({ candidateCount: 1, limit: { kind: "time", timeMs: 20_000 } });
      client.searches[1]?.callbacks.onStarted();
      client.searches[1]?.callbacks.onProgress(
        engineSuccess("d4", 1, { completedDepth: 1, nodes: 100 }),
        10,
      );
    });

    expect(result.current.state).toMatchObject({
      status: "analyzing",
      progress: { evaluationHalfPoints: 1, completedDepth: 1, nodes: 100 },
      nodesPerSecond: 10_000,
    });

    act(() => {
      result.current.cancel();
    });
    expect(result.current.state).toMatchObject({
      status: "ready",
      report: { evaluationHalfPoints: 7, completedDepth: 8, nodes: 50_000 },
    });
    // That rate was the new search's, not the one that found the cached report.
    expect(result.current.state).not.toHaveProperty("nodesPerSecond");
  });

  it("follows each search for the progress bar, from waiting to how it ended", () => {
    const client = new FakeEngineClient();
    const { result } = renderHook(() =>
      useEngineAnalysis(STANDARD_VARIANT, [square("d4")], client),
    );
    expect(result.current.motion).toBeNull();

    act(() => {
      result.current.analyze({ candidateCount: 1, limit: { kind: "nodes", nodes: 100_000 } });
    });
    expect(result.current.motion).toMatchObject({ phase: "waiting" });
    const id = result.current.motion?.id;

    act(() => {
      client.searches[0]?.callbacks.onStarted();
    });
    expect(result.current.motion).toMatchObject({
      phase: "searching",
      id,
      limit: { kind: "nodes", nodes: 100_000 },
      reports: 0,
    });

    act(() => {
      client.searches[0]?.callbacks.onProgress(engineSuccess("a1", 3, { nodes: 20_000 }), 500);
    });
    expect(result.current.motion).toMatchObject({
      phase: "searching",
      nodes: 20_000,
      reports: 1,
      nodesPerSecond: 40_000,
    });

    act(() => {
      client.searches[0]?.callbacks.onResult(
        engineSuccess("a1", 3, { nodes: 100_000, exact: true }),
        1_250,
      );
    });
    expect(result.current.motion).toEqual({ phase: "ended", id, how: "solved", elapsedMs: 1_250 });

    // The next search is another bar, and stopping it says so.
    act(() => {
      result.current.analyze({ candidateCount: 2, limit: { kind: "time", timeMs: 5_000 } });
      client.searches[1]?.callbacks.onStarted();
    });
    expect(result.current.motion?.id).not.toBe(id);
    act(() => {
      result.current.cancel();
    });
    expect(result.current.motion).toMatchObject({ phase: "ended", how: "stopped" });
  });

  it("gives the solved boards' searches no limit to measure by", () => {
    const client = new FakeEngineClient();
    const { result } = renderHook(() =>
      useEngineAnalysis({ boardSize: 5, handicapHalfPoints: 16 }, [], client),
    );

    act(() => {
      result.current.analyze({ candidateCount: 1, limit: { kind: "time", timeMs: 1_000 } });
      client.searches[0]?.callbacks.onStarted();
    });

    expect(result.current.motion).toMatchObject({ phase: "searching", limit: null });
  });

  it("shows no bar for a result the cache already had", () => {
    const client = new FakeEngineClient();
    const { result } = renderHook(() => useEngineAnalysis(STANDARD_VARIANT, [], client));

    act(() => {
      result.current.analyze({ candidateCount: 1, limit: { kind: "time", timeMs: 1_000 } });
      client.searches[0]?.callbacks.onResult(engineSuccess("d4", 7), 1_000);
      result.current.analyze({ candidateCount: 1, limit: { kind: "time", timeMs: 1_000 } });
    });

    expect(client.searches).toHaveLength(1);
    expect(result.current.motion).toBeNull();
  });

  it("cancels and clears a stale result when the board line changes", () => {
    const client = new FakeEngineClient();
    const { result, rerender } = renderHook(
      ({ moves }: { readonly moves: readonly Square[] }) =>
        useEngineAnalysis(STANDARD_VARIANT, moves, client),
      { initialProps: { moves: [square("d4")] } },
    );

    act(() => {
      result.current.analyze({ candidateCount: 1, limit: { kind: "time", timeMs: 1_000 } });
    });
    rerender({ moves: [square("d4"), square("a1")] });

    expect(client.searches[0]?.canceled).toBe(true);
    expect(result.current.state).toEqual({ status: "idle" });
  });

  it("shows only the results of the engine asked for last, each engine's apart", () => {
    const client = new FakeEngineClient();
    const { result } = renderHook(() =>
      useEngineAnalysis(STANDARD_VARIANT, [square("d4")], client),
    );
    const limit = { kind: "time", timeMs: 5_000 } as const;

    act(() => {
      result.current.analyze({ candidateCount: 1, limit, search: "minimax" });
      client.searches[0]?.callbacks.onResult(engineSuccess("a1", 6), 1_000);
    });
    expect(evaluationsOf(result.current.reports)).toEqual([null, 6]);

    // Another engine's search starts empty, rather than with the last one's lines.
    act(() => {
      result.current.analyze({ candidateCount: 1, limit, search: "mcts" });
    });
    expect(result.current.state).toEqual({ status: "loading" });
    expect(evaluationsOf(result.current.reports)).toEqual([null, null]);
    act(() => {
      client.searches[1]?.callbacks.onResult(engineSuccess("a1", 2), 1_000);
    });
    expect(evaluationsOf(result.current.reports)).toEqual([null, 2]);

    // Back on minimax with the same net, its result is still there.
    act(() => {
      result.current.analyze({ candidateCount: 1, limit, search: "minimax", net: DEFAULT_NET });
    });
    expect(result.current.state).toMatchObject({ status: "ready" });
    expect(evaluationsOf(result.current.reports)).toEqual([null, 6]);
  });

  it("reuses a completed result when the same position and settings return", () => {
    const client = new FakeEngineClient();
    const { result, rerender } = renderHook(
      ({ moves }: { readonly moves: readonly Square[] }) =>
        useEngineAnalysis(STANDARD_VARIANT, moves, client),
      { initialProps: { moves: [square("d4")] } },
    );

    act(() => {
      result.current.analyze({ candidateCount: 1, limit: { kind: "time", timeMs: 1_000 } });
      client.searches[0]?.callbacks.onResult(engineSuccess("a1", 5), 1_000);
    });
    rerender({ moves: [square("d4"), square("a1")] });
    rerender({ moves: [square("d4")] });

    act(() => {
      result.current.analyze({ candidateCount: 1, limit: { kind: "time", timeMs: 1_000 } });
    });

    expect(client.searches).toHaveLength(1);
    expect(result.current.state).toMatchObject({
      status: "ready",
      report: { evaluationHalfPoints: 5, nodes: 12_345 },
    });
    expect(evaluationsOf(result.current.reports)).toEqual([null, 5]);
  });

  it("keeps analyzed prefixes on the visible line while navigating", () => {
    const client = new FakeEngineClient();
    const { result, rerender } = renderHook(
      ({ moves }: { readonly moves: readonly Square[] }) =>
        useEngineAnalysis(STANDARD_VARIANT, moves, client),
      { initialProps: { moves: [square("d4")] } },
    );

    act(() => {
      result.current.analyze({ candidateCount: 1, limit: { kind: "time", timeMs: 1_000 } });
      client.searches[0]?.callbacks.onResult(engineSuccess("a1", 5), 1_000);
    });
    rerender({ moves: [square("d4"), square("a1")] });
    act(() => {
      result.current.analyze({ candidateCount: 1, limit: { kind: "time", timeMs: 1_000 } });
      client.searches[1]?.callbacks.onResult(engineSuccess("e4", -2), 1_000);
    });

    expect(evaluationsOf(result.current.reports)).toEqual([null, 5, -2]);
    rerender({ moves: [square("d4")] });
    expect(evaluationsOf(result.current.reports)).toEqual([null, 5]);
  });

  it("asks for the 5×5 board, then swaps in the full best line when the search ends", () => {
    const client = new FakeEngineClient();
    const fiveByFive = { boardSize: 5, handicapHalfPoints: 16 };
    const { result } = renderHook(() => useEngineAnalysis(fiveByFive, [square("c3")], client));

    act(() => {
      result.current.analyze({ candidateCount: 1, limit: { kind: "time", timeMs: 1_000 } });
    });
    expect(client.searches[0]?.request).toMatchObject({ boardSize: 5, handicapHalfPoints: 16 });

    act(() => {
      client.searches[0]?.callbacks.onStarted();
      client.searches[0]?.callbacks.onProgress(
        engineSuccess("b2", 0, { exact: true, nodes: 0 }),
        40,
      );
    });
    expect(result.current.state).toMatchObject({ progress: { exact: true } });

    act(() => {
      client.searches[0]?.callbacks.onResult(
        engineSuccess("b2", 0, { exact: true, nodes: 0, principalVariation: ["b2", "d4", "e5"] }),
        1_000,
      );
    });
    expect(result.current.state).toMatchObject({
      status: "ready",
      report: { exact: true, principalVariation: [square("b2"), square("d4"), square("e5")] },
    });

    act(() => {
      result.current.analyze({ candidateCount: 1, limit: { kind: "time", timeMs: 60_000 } });
    });
    // An exact answer needs no longer search.
    expect(client.searches).toHaveLength(1);
  });
});

function evaluationsOf(
  reports: readonly ({ readonly evaluationHalfPoints: number | null } | null)[],
): readonly (number | null)[] {
  return reports.map((report) => report?.evaluationHalfPoints ?? null);
}
