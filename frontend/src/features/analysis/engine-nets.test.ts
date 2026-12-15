import { describe, expect, it } from "vitest";

import { mctsNets } from "@poe2/engine-wasm";

import {
  DEFAULT_NET,
  ENGINE_NETS,
  engineNet,
  isEngineNet,
  MCTS_NET_HANDICAP_HALF_POINTS,
  NO_NET,
} from "./engine-nets.ts";

/** The nets proper, without no net, which comes last. */
const NETS = ENGINE_NETS.slice(0, -1);

describe("minimax's nets", () => {
  it("lists each net once, by name and file hash, with a line on its strength", () => {
    const names = ENGINE_NETS.map((net) => net.name);
    expect(new Set(names).size).toBe(names.length);
    for (const net of NETS) {
      expect(net.label).toBe(net.name);
      expect(net.evaluator).toBe("pattern-gain");
      expect(net.name).toMatch(/^[a-z0-9-]+\/g\d{3}$/u);
      expect(net.sha256).toMatch(/^[0-9a-f]{64}$/u);
      expect(net.strength).not.toBe("");
    }
  });

  it("says how strong each is by the gate it won, naming the openings, since books differ", () => {
    expect(NETS.map((net) => [net.name, net.url === null, net.strength])).toEqual([
      [
        "run2/g000",
        true,
        "Strongest, built in. Scored 56.6% vs run1/g002 over 334 holdout-v2 games.",
      ],
      ["run1/g002", false, "Scored 52.8% vs run1/g001 over 386 holdout games."],
      ["run1/g001", false, "Scored 66.2% vs run1/g000 over 136 holdout games."],
      ["run1/g000", false, "Scored 91.7% vs the netless v0.1 engine over 84 holdout games."],
    ]);
  });

  it("plays the strongest, listed first, until another is chosen", () => {
    expect(DEFAULT_NET).toBe(ENGINE_NETS[0].name);
    expect(engineNet(undefined).name).toBe(DEFAULT_NET);
    expect(engineNet("run0/g999").name).toBe(DEFAULT_NET);
    expect(isEngineNet(DEFAULT_NET)).toBe(true);
    expect(isEngineNet("run0/g999")).toBe(false);
  });

  it("offers no net last, as the weakest, judging by the board alone", () => {
    expect(isEngineNet(NO_NET)).toBe(true);
    expect(ENGINE_NETS.at(-1)).toEqual({
      name: NO_NET,
      label: "No net",
      evaluator: "two-ply-closure",
      sha256: null,
      url: null,
      strength: "Scores two placements past each line by the board alone, as before nets. Weakest.",
    });
    expect(engineNet(NO_NET).label).toBe("No net");
  });
});

describe("MCTS's nets", () => {
  it("has the one net that learned at 5½ points, so a new one fails until its handicap is written", () => {
    expect(mctsNets.map((net) => net.name)).toEqual(["mcts2/g000"]);
    expect(MCTS_NET_HANDICAP_HALF_POINTS).toBe(11);
  });
});
