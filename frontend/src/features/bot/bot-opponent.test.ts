import { describe, expect, it } from "vitest";

import {
  DEFAULT_MCTS_NET,
  DEFAULT_NET,
  ENGINE_NETS,
  NO_NET,
  SEARCH_NETS,
} from "../analysis/engine-nets.ts";
import {
  DEFAULT_BOT_OPPONENT,
  describeOpponent,
  describeSearch,
  isBotOpponent,
  nearestStop,
  NODE_STOPS,
  opponentMenace,
  opponentNet,
  TIME_STOPS,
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

  it("plays each search with a net of its own, the strongest unless another was chosen", () => {
    expect(DEFAULT_BOT_OPPONENT).toMatchObject({ search: "minimax", net: DEFAULT_NET });
    expect(isBotOpponent({ ...DEFAULT_BOT_OPPONENT, net: "run1/g001" })).toBe(true);
    expect(isBotOpponent({ ...DEFAULT_BOT_OPPONENT, search: "mcts", net: DEFAULT_MCTS_NET })).toBe(
      true,
    );
    // A net is a name.
    expect(isBotOpponent({ ...DEFAULT_BOT_OPPONENT, net: 7 })).toBe(false);

    // Saved before its search had nets, or naming one no longer offered, or one of the other search's.
    const saved = { search: "minimax", limit: { kind: "nodes", nodes: 10_000 } } as const;
    expect(opponentNet(saved)).toBe(DEFAULT_NET);
    expect(opponentNet({ ...saved, net: "run0/g999" })).toBe(DEFAULT_NET);
    expect(opponentNet({ ...saved, search: "mcts" })).toBe(DEFAULT_MCTS_NET);
    expect(opponentNet({ ...saved, search: "mcts", net: DEFAULT_NET })).toBe(DEFAULT_MCTS_NET);
    expect(opponentNet({ ...saved, search: "mcts", net: NO_NET })).toBe(NO_NET);
  });

  it("starts a new search on its strongest net, and keeps the net with a new limit", () => {
    const minimax = { ...DEFAULT_BOT_OPPONENT, net: "run1/g001" };

    expect(withSearch(minimax, "mcts").net).toBe(DEFAULT_MCTS_NET);
    expect(withSearch(withSearch(minimax, "mcts"), "minimax").net).toBe(DEFAULT_NET);
    expect(withSearch(minimax, "minimax")).toBe(minimax);
    expect(withLimit(minimax, { kind: "time", timeMs: 500 }).net).toBe("run1/g001");
    expect(withLimitKind(minimax, "time").net).toBe("run1/g001");
  });

  it("says what each search does, not how strong it is", () => {
    expect(describeSearch("minimax")).toMatch(/looks ahead through every reply/iu);
    expect(describeSearch("mcts")).toMatch(/likeliest moves/u);
    for (const search of ["minimax", "mcts"] as const) {
      expect(describeSearch(search)).not.toMatch(/strong|weak/iu);
    }
  });

  it("keeps about the same strength when the search changes: a simulation is worth ten positions", () => {
    const mcts = withSearch(DEFAULT_BOT_OPPONENT, "mcts");
    expect(mcts.limit).toEqual({ kind: "nodes", nodes: 1_000 });
    expect(opponentMenace(mcts)).toBe(opponentMenace(DEFAULT_BOT_OPPONENT));
    expect(withSearch(mcts, "minimax").limit).toEqual({ kind: "nodes", nodes: 10_000 });

    const strongest = { search: "minimax", limit: { kind: "nodes", nodes: 10_000_000 } } as const;
    expect(withSearch(strongest, "mcts").limit).toEqual({
      kind: "nodes",
      nodes: NODE_STOPS.mcts.at(-1),
    });
    expect(nearestStop([100, 300, 1_000], 250)).toBe(300);
  });

  it("starts a new kind of limit at its default stop, Ruthless for either search", () => {
    const nodes = { search: "minimax", limit: { kind: "nodes", nodes: 300 } } as const;

    expect(withLimitKind(nodes, "time").limit).toEqual({ kind: "time", timeMs: 1_000 });
    expect(withLimitKind(nodes, "nodes")).toBe(nodes);
    const timed = { search: "mcts", limit: { kind: "time", timeMs: 500 } } as const;
    expect(withLimitKind(timed, "nodes").limit).toEqual({ kind: "nodes", nodes: 1_000 });
  });

  it("is described by its search and limit, or as perfect on a solved board", () => {
    const opponent = { search: "mcts", limit: { kind: "nodes", nodes: 100_000 } } as const;

    expect(describeOpponent(opponent, 7)).toBe("MCTS, 100,000 simulations per move");
    expect(describeOpponent({ ...opponent, net: NO_NET }, 7)).toBe(
      "MCTS with no net, 100,000 simulations per move",
    );
    expect(describeOpponent({ search: "minimax", limit: { kind: "time", timeMs: 500 } }, 7)).toBe(
      "Minimax, 0.5 seconds per move",
    );
    expect(describeOpponent(opponent, 5)).toBe("Perfect play");
    // Only a net other than the strongest is named.
    expect(describeOpponent(DEFAULT_BOT_OPPONENT, 7)).toBe("Minimax, 10,000 positions per move");
  });

  it("starts minimax steady, a step up for each tenfold more positions", () => {
    const menaces = NODE_STOPS.minimax.map((nodes) =>
      opponentMenace(withLimit(DEFAULT_BOT_OPPONENT, { kind: "nodes", nodes })),
    );
    expect(menaces).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 4, 4, 4]);
    expect(opponentMenace(DEFAULT_BOT_OPPONENT)).toBe(3);
  });

  it("counts a simulation with MCTS's net as ten positions, and a random playout as a tenth of one", () => {
    const mcts = withSearch(DEFAULT_BOT_OPPONENT, "mcts");
    const menaces = (opponent: typeof mcts) =>
      NODE_STOPS.mcts.map((nodes) => opponentMenace(withLimit(opponent, { kind: "nodes", nodes })));
    // From ten simulations to a million: Steady, as minimax starts, to Merciless.
    expect(menaces(mcts)).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 4, 4, 4]);
    // Without its net MCTS is gentle below a thousand playouts, merciless only at its top.
    expect(menaces({ ...mcts, net: NO_NET })).toEqual([0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4]);
  });

  it("counts a time limit as the nodes a slower device would reach in it", () => {
    const minimax = TIME_STOPS.map((timeMs) =>
      opponentMenace(withLimit(DEFAULT_BOT_OPPONENT, { kind: "time", timeMs })),
    );
    // A tenth of a second is about 100,000 positions.
    expect(minimax).toEqual([4, 4, 4, 4, 4, 4, 4, 4]);
    const mcts = withSearch(DEFAULT_BOT_OPPONENT, "mcts");
    const timed = (opponent: typeof mcts) =>
      TIME_STOPS.map((timeMs) => opponentMenace(withLimit(opponent, { kind: "time", timeMs })));
    // As strong as minimax for the time, as MCTS with its net is at short time controls.
    expect(timed(mcts)).toEqual([4, 4, 4, 4, 4, 4, 4, 4]);
    expect(timed({ ...mcts, net: NO_NET })).toEqual([2, 2, 3, 3, 3, 4, 4, 4]);
  });

  it("is less menacing with a weaker net", () => {
    expect(opponentMenace(DEFAULT_BOT_OPPONENT)).toBe(3);
    // The second net, a gate below the strongest.
    expect(opponentMenace({ ...DEFAULT_BOT_OPPONENT, net: ENGINE_NETS[1]?.name ?? "" })).toBe(2);
  });

  it("counts a weaker net's nodes as fewer by what the gates above it scored, not by their number", () => {
    const mcts = withLimit(withSearch(DEFAULT_BOT_OPPONENT, "mcts"), {
      kind: "nodes",
      nodes: 3_000,
    });
    const menaces = SEARCH_NETS.mcts
      .slice(0, -1)
      .map(({ name }) => [name, opponentMenace({ ...mcts, net: name })]);
    // Three gates won by 51% to 56% put mcts4/g000 about one and a half doublings below the
    // strongest, still Ruthless at 3,000 simulations; its own 58% puts mcts2/g000 a step down.
    expect(menaces).toEqual([
      ["mcts5/g002", 3],
      ["mcts5/g001", 3],
      ["mcts5/g000", 3],
      ["mcts4/g000", 3],
      ["mcts2/g000", 2],
    ]);
  });

  it("is least menacing with no net, two steps below the strongest", () => {
    const noNet = { ...DEFAULT_BOT_OPPONENT, net: NO_NET };
    expect(opponentMenace(noNet)).toBe(1);
    expect(opponentMenace(withLimit(noNet, { kind: "nodes", nodes: 100 }))).toBe(0);
    // Played and named as no net, not as the strongest.
    expect(opponentNet(noNet)).toBe(NO_NET);
    expect(describeOpponent(noNet, 7)).toBe("Minimax with no net, 10,000 positions per move");
  });
});
