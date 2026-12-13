import { describe, expect, it } from "vitest";

import { DEFAULT_NET } from "../analysis/engine-nets.ts";
import {
  DEFAULT_BOT_OPPONENT,
  describeOpponent,
  describeSearch,
  isBotOpponent,
  nearestStop,
  NODE_STOPS,
  opponentNet,
  withLimit,
  withLimitKind,
  withSearch,
} from "./bot-opponent.ts";

describe("the bot's opponent", () => {
  it("accepts only the searches and stops it offers", () => {
    expect(isBotOpponent({ search: "mcts", limit: { kind: "nodes", nodes: 10_000 } })).toBe(true);
    expect(isBotOpponent({ search: "minimax", limit: { kind: "time", timeMs: 500 } })).toBe(true);
    expect(isBotOpponent({ search: "mcts", limit: { kind: "nodes", nodes: 10_000_000 } })).toBe(
      false,
    );
    expect(isBotOpponent({ search: "alpha", limit: { kind: "time", timeMs: 500 } })).toBe(false);
    expect(isBotOpponent(null)).toBe(false);
  });

  it("plays minimax with a net, the strongest unless another was chosen, and MCTS with none", () => {
    expect(DEFAULT_BOT_OPPONENT).toMatchObject({ search: "minimax", net: DEFAULT_NET });
    expect(isBotOpponent({ ...DEFAULT_BOT_OPPONENT, net: "run1/g001" })).toBe(true);
    // MCTS reads no net, and a net is a name.
    expect(isBotOpponent({ ...DEFAULT_BOT_OPPONENT, search: "mcts" })).toBe(false);
    expect(isBotOpponent({ ...DEFAULT_BOT_OPPONENT, net: 7 })).toBe(false);

    // Saved before a net could be chosen, or naming one no longer offered.
    const saved = { search: "minimax", limit: { kind: "nodes", nodes: 10_000 } } as const;
    expect(opponentNet(saved)).toBe(DEFAULT_NET);
    expect(opponentNet({ ...saved, net: "run0/g999" })).toBe(DEFAULT_NET);
    expect(opponentNet({ ...saved, search: "mcts" })).toBeNull();
  });

  it("drops the net for MCTS, starts minimax on the strongest, and keeps the net with a new limit", () => {
    const minimax = { ...DEFAULT_BOT_OPPONENT, net: "run1/g001" };

    expect(withSearch(minimax, "mcts")).not.toHaveProperty("net");
    expect(withSearch(withSearch(minimax, "mcts"), "minimax").net).toBe(DEFAULT_NET);
    expect(withSearch(minimax, "minimax")).toBe(minimax);
    expect(withLimit(minimax, { kind: "time", timeMs: 500 }).net).toBe("run1/g001");
    expect(withLimitKind(minimax, "time").net).toBe("run1/g001");
  });

  it("says what each search does, not how strong it is", () => {
    expect(describeSearch("minimax")).toMatch(/looks ahead through every reply.*net/iu);
    expect(describeSearch("mcts")).toMatch(/random games/u);
    for (const search of ["minimax", "mcts"] as const) {
      expect(describeSearch(search)).not.toMatch(/strong|weak/iu);
    }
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

    expect(describeOpponent(opponent, 7)).toBe("MCTS, 100,000 playouts per move");
    expect(describeOpponent({ search: "minimax", limit: { kind: "time", timeMs: 500 } }, 7)).toBe(
      "Minimax, 0.5 seconds per move",
    );
    expect(describeOpponent(opponent, 5)).toBe("Perfect play");
    // Only a net other than the strongest is named.
    expect(describeOpponent(DEFAULT_BOT_OPPONENT, 7)).toBe("Minimax, 10,000 positions per move");
  });
});
