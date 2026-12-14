import { describe, expect, it } from "vitest";

import {
  searchBarState,
  searchFraction,
  spannedFraction,
  type SearchMotion,
} from "./search-motion.ts";

function searching(changes: Partial<Extract<SearchMotion, { phase: "searching" }>> = {}) {
  return {
    phase: "searching",
    id: 1,
    startedAt: 1_000,
    limit: { kind: "time", timeMs: 2_000 },
    nodes: 0,
    reports: 0,
    reportedAt: 1_000,
    nodesPerSecond: null,
    ...changes,
  } as const satisfies SearchMotion;
}

describe("searchFraction", () => {
  it("counts a timed search's share of its time", () => {
    const motion = searching();

    expect(searchFraction(motion, 1_000)).toBe(0);
    expect(searchFraction(motion, 1_500)).toBe(0.25);
    expect(searchFraction(motion, 9_000)).toBe(1);
  });

  it("carries a node limit on at the search's rate between reports, short of the end", () => {
    const motion = searching({
      limit: { kind: "nodes", nodes: 1_000_000 },
      nodes: 200_000,
      reportedAt: 2_000,
      nodesPerSecond: 400_000,
    });

    expect(searchFraction(motion, 2_000)).toBe(0.2);
    expect(searchFraction(motion, 2_500)).toBe(0.4);
    // Only the search's end says it is done.
    expect(searchFraction(motion, 60_000)).toBe(0.995);
  });

  it("starts an MCTS node limit at the simulations it carried over", () => {
    const motion = searching({ limit: { kind: "nodes", nodes: 100_000 }, nodes: 30_000 });

    expect(searchFraction(motion, 1_000)).toBe(0.3);
  });

  it("cannot tell how far a search has come while it waits, or with no limit", () => {
    expect(searchFraction({ phase: "waiting", id: 1 }, 5_000)).toBeNull();
    expect(searchFraction(searching({ limit: null }), 5_000)).toBeNull();
  });

  it("fills a search that ended by its limit or a solution, and holds a stopped one", () => {
    for (const how of ["limit", "solved"] as const) {
      expect(searchFraction({ phase: "ended", id: 1, how, elapsedMs: 900 }, 0)).toBe(1);
    }
    expect(searchFraction({ phase: "ended", id: 1, how: "stopped", elapsedMs: 900 }, 0)).toBeNull();
  });
});

describe("spannedFraction", () => {
  it("draws one search of a run as its slice of the run", () => {
    const span = { before: 3, of: 10 };

    expect(spannedFraction(searching({ span }), 2_000)).toBe(0.35);
    expect(spannedFraction({ phase: "waiting", id: 1, span }, 0)).toBe(0.3);
    expect(spannedFraction({ phase: "ended", id: 1, how: "limit", elapsedMs: 1, span }, 0)).toBe(1);
  });

  it("is the search's own share without a run", () => {
    expect(spannedFraction(searching(), 2_000)).toBe(0.5);
  });
});

describe("searchBarState", () => {
  it("draws nothing for a search over before it was worth drawing", () => {
    expect(searchBarState({ phase: "ended", id: 1, how: "solved", elapsedMs: 40 })).toBe("instant");
    expect(searchBarState({ phase: "ended", id: 1, how: "solved", elapsedMs: 900 })).toBe("solved");
    expect(searchBarState({ phase: "ended", id: 1, how: "limit", elapsedMs: 900 })).toBe(
      "finished",
    );
    expect(searchBarState(searching())).toBe("searching");
  });

  it("finishes a run of searches however quick its last one was", () => {
    const span = { before: 9, of: 10 };

    expect(searchBarState({ phase: "ended", id: 1, how: "limit", elapsedMs: 0, span })).toBe(
      "finished",
    );
  });
});
