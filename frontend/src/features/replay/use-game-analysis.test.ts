import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { parseSquare, STANDARD_VARIANT, type Square } from "@poe2/rules";

import { engineSuccess, FakeEngineClient } from "../../test/engine.ts";
import { clearEngineAnalysisCache } from "../analysis/engine-analysis-cache.ts";
import { useGameAnalysis } from "./use-game-analysis.ts";

function square(notation: string): Square {
  const parsed = parseSquare(notation);
  if (parsed === null) {
    throw new RangeError(notation);
  }
  return parsed;
}

describe("useGameAnalysis", () => {
  afterEach(clearEngineAnalysisCache);

  it("searches the selected replay prefix with its visible settings", () => {
    const client = new FakeEngineClient();
    const { result } = renderHook(() =>
      useGameAnalysis(
        {
          variant: STANDARD_VARIANT,
          moves: [square("d4"), square("a1")],
          terminalEvaluationHalfPoints: null,
        },
        client,
      ),
    );

    act(() => {
      result.current.analyzePosition(1, {
        candidateCount: 4,
        limit: { kind: "time", timeMs: 20_000 },
      });
    });
    expect(client.searches[0]?.request).toEqual({
      moves: ["d4"],
      searchTimeMs: 20_000,
      multiPv: 4,
      handicapHalfPoints: 14,
    });

    act(() => {
      client.searches[0]?.callbacks.onStarted();
      client.searches[0]?.callbacks.onProgress(
        engineSuccess("a1", 1, { completedDepth: 1, nodes: 10_000 }),
        250,
      );
    });
    expect(result.current.state).toMatchObject({
      status: "analyzing",
      progress: {
        ply: 1,
        report: { evaluationHalfPoints: 1, completedDepth: 1, nodes: 10_000 },
      },
      nodesPerSecond: 40_000,
      points: [null, null, null],
    });

    act(() => {
      client.searches[0]?.callbacks.onProgress(
        engineSuccess("a1", 2, { completedDepth: 2, nodes: 30_000 }),
        500,
      );
    });
    expect(result.current.state).toMatchObject({
      status: "analyzing",
      progress: {
        ply: 1,
        report: { evaluationHalfPoints: 2, completedDepth: 2, nodes: 30_000 },
      },
      nodesPerSecond: 60_000,
    });

    act(() => {
      client.searches[0]?.callbacks.onResult(engineSuccess("a1", 3, { nodes: 40_000 }), 1_000);
    });
    expect(result.current.state).toMatchObject({
      status: "ready",
      points: [null, { kind: "search", ply: 1, report: { evaluationHalfPoints: 3 } }, null],
    });
  });

  it("fills every missing game prefix sequentially and uses the exact terminal point", () => {
    const client = new FakeEngineClient();
    const { result } = renderHook(() =>
      useGameAnalysis(
        {
          variant: STANDARD_VARIANT,
          moves: [square("d4"), square("a1")],
          terminalEvaluationHalfPoints: -7,
        },
        client,
      ),
    );

    expect(result.current.state.points[2]).toEqual({
      kind: "terminal",
      ply: 2,
      evaluationHalfPoints: -7,
    });
    act(() => {
      result.current.analyzeGame({ candidateCount: 1, limit: { kind: "time", timeMs: 1_000 } });
    });
    expect(client.searches[0]?.request.moves).toEqual([]);

    act(() => {
      client.searches[0]?.callbacks.onStarted();
      client.searches[0]?.callbacks.onResult(engineSuccess("d4", 5), 1_000);
    });
    expect(client.searches[1]?.request.moves).toEqual(["d4"]);
    expect(result.current.state.points[0]).toMatchObject({ kind: "search", ply: 0 });

    act(() => {
      client.searches[1]?.callbacks.onStarted();
      client.searches[1]?.callbacks.onResult(engineSuccess("a1", 1), 1_000);
    });

    expect(client.searches.map((search) => search.request)).toEqual([
      { moves: [], searchTimeMs: 1_000, multiPv: 1, handicapHalfPoints: 14 },
      { moves: ["d4"], searchTimeMs: 1_000, multiPv: 1, handicapHalfPoints: 14 },
    ]);
    expect(result.current.state).toMatchObject({
      status: "ready",
      points: [
        { kind: "search", ply: 0, report: { evaluationHalfPoints: 5 } },
        { kind: "search", ply: 1, report: { evaluationHalfPoints: 1 } },
        { kind: "terminal", ply: 2, evaluationHalfPoints: -7 },
      ],
    });
  });

  it("draws a whole game's analysis as one bar across its positions", () => {
    const client = new FakeEngineClient();
    const { result } = renderHook(() =>
      useGameAnalysis(
        {
          variant: STANDARD_VARIANT,
          moves: [square("d4"), square("a1")],
          terminalEvaluationHalfPoints: -7,
        },
        client,
      ),
    );

    act(() => {
      result.current.analyzeGame({ candidateCount: 1, limit: { kind: "time", timeMs: 1_000 } });
    });
    // The finished board is known already, so one of three is done.
    expect(result.current.motion).toMatchObject({ phase: "waiting", span: { before: 1, of: 3 } });
    const id = result.current.motion?.id;

    act(() => {
      client.searches[0]?.callbacks.onStarted();
      client.searches[0]?.callbacks.onResult(engineSuccess("d4", 5), 1_000);
    });
    // One bar runs on between positions rather than ending with each.
    act(() => {
      client.searches[1]?.callbacks.onStarted();
    });
    expect(result.current.motion).toMatchObject({
      phase: "searching",
      id,
      span: { before: 2, of: 3 },
    });

    act(() => {
      client.searches[1]?.callbacks.onResult(engineSuccess("a1", 1), 1_000);
    });
    expect(result.current.motion).toMatchObject({ phase: "ended", id, how: "limit" });
  });

  it("ends one position's bar with its search", () => {
    const client = new FakeEngineClient();
    const { result } = renderHook(() =>
      useGameAnalysis(
        { variant: STANDARD_VARIANT, moves: [square("d4")], terminalEvaluationHalfPoints: null },
        client,
      ),
    );

    act(() => {
      result.current.analyzePosition(1, {
        candidateCount: 1,
        limit: { kind: "time", timeMs: 1_000 },
      });
      client.searches[0]?.callbacks.onStarted();
    });
    expect(result.current.motion).toMatchObject({ phase: "searching" });
    expect(result.current.motion).not.toHaveProperty("span");

    act(() => {
      client.searches[0]?.callbacks.onResult(engineSuccess("a1", 2), 1_000);
    });
    expect(result.current.motion).toMatchObject({ phase: "ended", how: "limit", elapsedMs: 1_000 });
  });

  it("retains completed batch points when cancellation kills the active Worker", () => {
    const client = new FakeEngineClient();
    const { result } = renderHook(() =>
      useGameAnalysis(
        {
          variant: STANDARD_VARIANT,
          moves: [square("d4"), square("a1")],
          terminalEvaluationHalfPoints: null,
        },
        client,
      ),
    );

    act(() => {
      result.current.analyzeGame({ candidateCount: 1, limit: { kind: "time", timeMs: 1_000 } });
      client.searches[0]?.callbacks.onStarted();
      client.searches[0]?.callbacks.onResult(engineSuccess("d4", 5), 1_000);
    });
    act(() => {
      result.current.cancel();
    });

    expect(client.searches[1]?.canceled).toBe(true);
    expect(result.current.state).toMatchObject({
      status: "ready",
      points: [{ kind: "search", ply: 0 }, null, null],
    });
  });

  it("reuses a completed selected-position search without starting the Worker again", () => {
    const client = new FakeEngineClient();
    const { result } = renderHook(() =>
      useGameAnalysis(
        {
          variant: STANDARD_VARIANT,
          moves: [square("d4"), square("a1")],
          terminalEvaluationHalfPoints: null,
        },
        client,
      ),
    );
    const settings = { candidateCount: 1, limit: { kind: "time", timeMs: 1_000 } } as const;

    act(() => {
      result.current.analyzePosition(1, settings);
      client.searches[0]?.callbacks.onResult(engineSuccess("a1", 3), 1_000);
    });
    act(() => {
      result.current.analyzePosition(1, settings);
    });

    expect(client.searches).toHaveLength(1);
    expect(result.current.state).toMatchObject({
      status: "ready",
      points: [null, { kind: "search", report: { evaluationHalfPoints: 3 } }, null],
    });
  });
});
