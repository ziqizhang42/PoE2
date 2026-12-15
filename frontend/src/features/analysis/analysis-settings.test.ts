import { describe, expect, it } from "vitest";

import type { KeyValueStore } from "../../theme/theme.ts";
import {
  ANALYSIS_NODE_CHOICES,
  analysisNodesAt,
  analysisNodesIndex,
  analysisTimeAt,
  analysisTimeIndex,
  browserEngineSettingsStorage,
  DEFAULT_ENGINE_SETTINGS,
  ENGINE_SETTINGS_STORAGE_KEY,
  engineIdentity,
  engineMemoryMb,
  engineUnit,
  formatAnalysisLimit,
  formatCandidateLines,
  gameAnalysisLimit,
  liveAnalysisLimit,
  MAX_ANALYSIS_TIME_MS,
  MCTS_LINE_SHARES,
  positionAnalysisSettings,
  requestedLineCount,
  ALL_LINES,
  MAX_CANDIDATE_COUNT,
  searchLines,
  searchNet,
  shareFraction,
  viewerAtPly,
  viewerOf,
} from "./analysis-settings.ts";
import { DEFAULT_MCTS_NET, DEFAULT_NET, NO_NET } from "./engine-nets.ts";

function memoryStore(initial: Record<string, string> = {}): KeyValueStore & {
  readonly entries: Map<string, string>;
} {
  const entries = new Map(Object.entries(initial));
  return {
    entries,
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => {
      entries.set(key, value);
    },
  };
}

describe("engine settings", () => {
  it("round-trips every time choice through its slider index", () => {
    for (let index = 0; index <= analysisTimeIndex(MAX_ANALYSIS_TIME_MS); index += 1) {
      expect(analysisTimeIndex(analysisTimeAt(index))).toBe(index);
    }
    expect(
      positionAnalysisSettings({ kind: "time", timeMs: 20_000 }, { candidateCount: 5 }),
    ).toEqual({
      candidateCount: 5,
      limit: { kind: "time", timeMs: 20_000 },
      search: "minimax",
      net: DEFAULT_NET,
    });
  });

  it("keeps a result apart for each engine: each search with each of its nets", () => {
    expect(engineIdentity({})).toBe(`minimax ${DEFAULT_NET}`);
    expect(engineIdentity({ search: "minimax", net: DEFAULT_NET })).toBe(
      engineIdentity({ search: "minimax" }),
    );
    // A net not offered is the strongest one, which is what the engine loads for it.
    expect(engineIdentity({ net: "no/such" })).toBe(engineIdentity({}));
    // MCTS has nets of its own, so minimax's is no choice of it.
    expect(engineIdentity({ search: "mcts", net: DEFAULT_NET })).toBe(`mcts ${DEFAULT_MCTS_NET}`);
    expect(engineIdentity({ search: "mcts", net: NO_NET })).toBe("mcts none");
    expect(engineIdentity({ search: "minimax", net: NO_NET })).toBe("minimax none");
  });

  it("gives the analysis the net of the search chosen", () => {
    const settings = { ...DEFAULT_ENGINE_SETTINGS, net: "run1/g000", mctsNet: NO_NET };
    expect(searchNet(settings)).toBe("run1/g000");
    expect(searchNet({ ...settings, search: "mcts" })).toBe(NO_NET);
    expect(
      positionAnalysisSettings({ kind: "time", timeMs: 1_000 }, { search: "mcts" }),
    ).toMatchObject({
      net: DEFAULT_MCTS_NET,
    });
  });

  it("round-trips every node choice through its slider index", () => {
    ANALYSIS_NODE_CHOICES.forEach((nodes, index) => {
      expect(analysisNodesIndex(nodes)).toBe(index);
      expect(analysisNodesAt(index)).toBe(nodes);
    });
    expect(analysisNodesAt(-1)).toBe(1_000);
    expect(analysisNodesAt(99)).toBe(100_000_000_000);
  });

  it("counts MCTS's limit in simulations, and its values on 7×7 as win rates", () => {
    expect(formatAnalysisLimit({ kind: "nodes", nodes: 300_000 }, "short", "mcts")).toBe(
      "300K sims",
    );
    expect(formatAnalysisLimit({ kind: "nodes", nodes: 300_000 }, "long", "mcts")).toBe(
      "300 thousand simulations",
    );
    expect(formatAnalysisLimit({ kind: "time", timeMs: 1_000 }, "short", "mcts")).toBe("1 sec");
    expect(engineUnit("mcts", 7)).toBe("winRate");
    expect(engineUnit("mcts", 5)).toBe("halfPoints");
    expect(engineUnit("minimax", 7)).toBe("halfPoints");
  });

  it("names a limit briefly or in full", () => {
    expect(formatAnalysisLimit({ kind: "time", timeMs: 5_000 }, "short")).toBe("5 sec");
    expect(formatAnalysisLimit({ kind: "nodes", nodes: 300_000 }, "short")).toBe("300K nodes");
    expect(formatAnalysisLimit({ kind: "nodes", nodes: 300_000 })).toBe("300 thousand nodes");
    expect(formatAnalysisLimit({ kind: "nodes", nodes: 10_000_000_000 }, "short")).toBe(
      "10B nodes",
    );
  });

  it("stops live and game analysis each by its own kind of limit, keeping the other's value", () => {
    const settings = {
      ...DEFAULT_ENGINE_SETTINGS,
      liveAnalysisBy: "nodes",
      liveAnalysisNodes: 3_000_000,
      gameAnalysisTimeMs: 5_000,
    } as const;

    expect(liveAnalysisLimit(settings)).toEqual({ kind: "nodes", nodes: 3_000_000 });
    expect(gameAnalysisLimit(settings)).toEqual({ kind: "time", timeMs: 5_000 });
    expect(gameAnalysisLimit({ ...settings, gameAnalysisBy: "nodes" })).toEqual({
      kind: "nodes",
      nodes: 1_000_000,
    });
  });

  it("persists valid settings and ignores malformed or unsupported values", () => {
    const store = memoryStore();
    const storage = browserEngineSettingsStorage(store);
    const settings = {
      search: "mcts",
      net: DEFAULT_NET,
      mctsNet: NO_NET,
      perspective: "sideToMove",
      candidateCount: 5,
      mctsCandidateCount: 49,
      mctsLineShare: "0.1%",
      liveAnalysisBy: "nodes",
      liveAnalysisTimeMs: MAX_ANALYSIS_TIME_MS,
      liveAnalysisNodes: 30_000_000,
      gameAnalysisBy: "time",
      gameAnalysisTimeMs: 20_000,
      gameAnalysisNodes: 100_000,
      threads: 6,
      hashMb: 256,
    } as const;

    storage.write(settings);

    expect(storage.read()).toEqual(settings);
    expect(store.entries.get(ENGINE_SETTINGS_STORAGE_KEY)).toBe(
      '{"search":"mcts","net":"run2/g000","mctsNet":"none","perspective":"sideToMove","candidateCount":5,"mctsCandidateCount":49,"mctsLineShare":"0.1%","liveAnalysisBy":"nodes","liveAnalysisTimeMs":43200000,"liveAnalysisNodes":30000000,"gameAnalysisBy":"time","gameAnalysisTimeMs":20000,"gameAnalysisNodes":100000,"threads":6,"hashMb":256}',
    );

    // Saved before the search, perspective, candidate count, node limits, threads and table were settings.
    store.entries.set(
      ENGINE_SETTINGS_STORAGE_KEY,
      '{"liveAnalysisTimeMs":5000,"gameAnalysisTimeMs":20000}',
    );
    expect(storage.read()).toEqual({
      search: "minimax",
      net: DEFAULT_NET,
      mctsNet: DEFAULT_MCTS_NET,
      perspective: "playerOne",
      candidateCount: 1,
      mctsCandidateCount: 5,
      mctsLineShare: "10%",
      liveAnalysisBy: "time",
      liveAnalysisTimeMs: 5_000,
      liveAnalysisNodes: 1_000_000,
      gameAnalysisBy: "time",
      gameAnalysisTimeMs: 20_000,
      gameAnalysisNodes: 1_000_000,
      threads: 1,
      hashMb: 64,
    });

    // A net no longer offered falls back to its search's strongest, and keeps the rest; so
    // does one of the other search's.
    store.entries.set(
      ENGINE_SETTINGS_STORAGE_KEY,
      '{"search":"minimax","net":"run0/g999","mctsNet":"run1/g002","liveAnalysisTimeMs":5000,"gameAnalysisTimeMs":20000}',
    );
    expect(storage.read()).toMatchObject({
      net: DEFAULT_NET,
      mctsNet: DEFAULT_MCTS_NET,
      liveAnalysisTimeMs: 5_000,
    });

    // MCTS's count or share, missing or not offered, takes its default alone, as a net does.
    for (const mctsLines of [
      "",
      ',"mctsCandidateCount":6,"mctsLineShare":"5%"',
      ',"mctsCandidateCount":"2","mctsLineShare":3',
    ]) {
      store.entries.set(
        ENGINE_SETTINGS_STORAGE_KEY,
        `{"candidateCount":3${mctsLines},"liveAnalysisTimeMs":5000,"gameAnalysisTimeMs":20000}`,
      );
      expect(storage.read()).toMatchObject({
        candidateCount: 3,
        mctsCandidateCount: 5,
        mctsLineShare: "10%",
      });
    }

    for (const unsupported of [
      '"search":"alphabeta"',
      '"perspective":"playerTwo"',
      '"candidateCount":6',
      '"liveAnalysisBy":"depth"',
      '"gameAnalysisBy":"nodes","gameAnalysisNodes":5000',
      '"liveAnalysisNodes":0',
      '"threads":0',
      '"threads":257',
      '"threads":2.5',
      '"hashMb":48',
      '"hashMb":4096',
    ]) {
      store.entries.set(
        ENGINE_SETTINGS_STORAGE_KEY,
        `{${unsupported},"liveAnalysisTimeMs":5000,"gameAnalysisTimeMs":20000}`,
      );
      expect(storage.read()).toBeNull();
    }
  });

  it("keeps each search's lines, MCTS's a count and a share, asking MCTS for every move", () => {
    const settings = {
      ...DEFAULT_ENGINE_SETTINGS,
      candidateCount: 3,
      mctsCandidateCount: 2,
      mctsLineShare: "1%",
    } as const;

    expect(searchLines(settings)).toEqual({ count: 3, share: null });
    expect(searchLines({ ...settings, search: "mcts" })).toEqual({ count: 2, share: "1%" });
    // Minimax pays depth for each line; MCTS's lines are free, so on 7×7 it asks for every move,
    // the engine's limits, which engine-nets.node.test.ts checks.
    expect([MAX_CANDIDATE_COUNT, ALL_LINES]).toEqual([5, 49]);
    expect(requestedLineCount({ count: 3, share: null }, 7)).toBe(3);
    expect(requestedLineCount({ count: 2, share: "1%" }, 7)).toBe(ALL_LINES);
    // The solved boards read either search's lines from a table, a line a square at most.
    expect(requestedLineCount({ count: 2, share: "1%" }, 5)).toBe(2);
    expect(requestedLineCount({ count: ALL_LINES, share: "1%" }, 5)).toBe(25);
    expect(requestedLineCount({ count: ALL_LINES, share: "1%" }, 3)).toBe(9);
    expect(MCTS_LINE_SHARES.map(shareFraction)).toEqual([0.1, 0.03, 0.01, 0.001, 0]);
    expect(formatCandidateLines({ count: 1, share: null })).toBe("1 line");
    expect(formatCandidateLines({ count: 3, share: "0.1%" })).toBe("3 lines · ≥0.1% sims");
    expect(formatCandidateLines({ count: ALL_LINES, share: "10%" })).toBe("all lines · ≥10% sims");
    // Any share asks nothing of a line's simulations, so only its count is named.
    expect(formatCandidateLines({ count: 5, share: "any" })).toBe("5 lines");
    expect(formatCandidateLines({ count: ALL_LINES, share: "any" })).toBe("all lines");
  });

  it("shows values for Player 1, or for whichever player is to move", () => {
    expect(DEFAULT_ENGINE_SETTINGS.perspective).toBe("playerOne");
    expect(viewerOf("playerOne", 2)).toBe(1);
    expect(viewerOf("sideToMove", 1)).toBe(1);
    expect(viewerOf("sideToMove", 2)).toBe(2);
    expect([0, 1, 2, 3].map((ply) => viewerAtPly("sideToMove", ply))).toStrictEqual([1, 2, 1, 2]);
    expect([0, 1].map((ply) => viewerAtPly("playerOne", ply))).toStrictEqual([1, 1]);
  });

  it("counts the memory a 7×7 engine takes as the package documents it", () => {
    expect(engineMemoryMb(1, 64)).toBe(80);
    expect(engineMemoryMb(1, 16)).toBe(32);
    expect(engineMemoryMb(16, 1024)).toBe(1_070);
    expect(engineMemoryMb(256, 2048)).toBe(2_574);
    // MCTS sets aside 1/256 of its tree again, in whole MiB.
    expect(engineMemoryMb(1, 64, "mcts")).toBe(81);
    expect(engineMemoryMb(1, 2048, "mcts")).toBe(2_072);
  });

  it("degrades safely when storage is unavailable or corrupt", () => {
    expect(
      browserEngineSettingsStorage(memoryStore({ [ENGINE_SETTINGS_STORAGE_KEY]: "{" })).read(),
    ).toBeNull();
    const unavailable = browserEngineSettingsStorage(null);
    expect(unavailable.read()).toBeNull();
    expect(() => {
      unavailable.write(DEFAULT_ENGINE_SETTINGS);
    }).not.toThrow();
  });
});
