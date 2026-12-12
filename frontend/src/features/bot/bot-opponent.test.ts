import { describe, expect, it } from "vitest";

import {
  describeOpponent,
  isBotOpponent,
  nearestStop,
  NODE_STOPS,
  withLimitKind,
  withSearch,
} from "./bot-opponent.ts";

describe("the bot's strength", () => {
  it("accepts only the searches and stops it offers", () => {
    expect(isBotOpponent({ search: "mcts", limit: { kind: "nodes", nodes: 10_000 } })).toBe(true);
    expect(isBotOpponent({ search: "minimax", limit: { kind: "time", timeMs: 500 } })).toBe(true);
    expect(isBotOpponent({ search: "mcts", limit: { kind: "nodes", nodes: 10_000_000 } })).toBe(
      false,
    );
    expect(isBotOpponent({ search: "alpha", limit: { kind: "time", timeMs: 500 } })).toBe(false);
    expect(isBotOpponent(null)).toBe(false);
  });

  it("keeps about the same node limit when the search changes", () => {
    const strongest = { search: "minimax", limit: { kind: "nodes", nodes: 10_000_000 } } as const;

    expect(withSearch(strongest, "mcts").limit).toEqual({
      kind: "nodes",
      nodes: NODE_STOPS.mcts.at(-1),
    });
    expect(nearestStop([100, 300, 1_000], 250)).toBe(300);
  });

  it("starts a new kind of limit at its default stop", () => {
    const nodes = { search: "minimax", limit: { kind: "nodes", nodes: 300 } } as const;

    expect(withLimitKind(nodes, "time").limit).toEqual({ kind: "time", timeMs: 1_000 });
    expect(withLimitKind(nodes, "nodes")).toBe(nodes);
  });

  it("is described by its search and limit, or as perfect on a solved board", () => {
    const opponent = { search: "mcts", limit: { kind: "nodes", nodes: 100_000 } } as const;

    expect(describeOpponent(opponent, 7)).toBe("MCTS, 100,000 simulations per move");
    expect(describeOpponent({ search: "minimax", limit: { kind: "time", timeMs: 500 } }, 7)).toBe(
      "Minimax, 0.5 seconds per move",
    );
    expect(describeOpponent(opponent, 5)).toBe("Perfect play");
  });
});
