import { describe, expect, it } from "vitest";

import { engineSuccess } from "../../test/engine.ts";
import {
  calculateNodesPerSecond,
  formatNodesPerSecond,
  nodesPerSecondSince,
  rateOrigin,
} from "./engine-search-rate.ts";

describe("engine search rate", () => {
  it("derives a compact node rate from Worker elapsed time", () => {
    const rate = calculateNodesPerSecond(965_000, 250);

    expect(rate).toBe(3_860_000);
    expect(formatNodesPerSecond(rate ?? 0)).toBe("3.9M");
  });

  it("counts minimax from the start, and MCTS from its first report", () => {
    const minimax = engineSuccess("d4", 3, { nodes: 10_000 });
    expect(rateOrigin(minimax, 250)).toStrictEqual({ nodes: 0, elapsedMs: 0 });

    // An MCTS search carrying 500,000 simulations over from the search before.
    const mcts = engineSuccess("d4", 3, { nodes: 500_001 });
    const reused = { ...mcts, lines: [{ ...mcts.lines[0]!, winRate: 0.6, visits: 400_000 }] };
    const origin = rateOrigin(reused, 2);
    expect(nodesPerSecondSince(origin, 500_001, 2)).toBeNull();
    expect(nodesPerSecondSince(origin, 600_001, 502)).toBe(200_000);
  });

  it("rejects an elapsed interval that cannot produce a meaningful rate", () => {
    expect(calculateNodesPerSecond(1_000, 0)).toBeNull();
    expect(calculateNodesPerSecond(-1, 100)).toBeNull();
  });
});
