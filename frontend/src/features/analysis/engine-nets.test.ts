import { describe, expect, it } from "vitest";

import { DEFAULT_NET, ENGINE_NETS, engineNet, isEngineNet } from "./engine-nets.ts";

describe("minimax's nets", () => {
  it("lists each net once, by name and file hash, with a line on its strength", () => {
    const names = ENGINE_NETS.map((net) => net.name);
    expect(new Set(names).size).toBe(names.length);
    for (const net of ENGINE_NETS) {
      expect(net.name).toMatch(/^[a-z0-9-]+\/g\d{3}$/u);
      expect(net.sha256).toMatch(/^[0-9a-f]{64}$/u);
      expect(net.strength).not.toBe("");
    }
  });

  it("plays the strongest, listed first, until another is chosen", () => {
    expect(DEFAULT_NET).toBe(ENGINE_NETS[0].name);
    expect(engineNet(undefined).name).toBe(DEFAULT_NET);
    expect(engineNet("run0/g999").name).toBe(DEFAULT_NET);
    expect(isEngineNet(DEFAULT_NET)).toBe(true);
    expect(isEngineNet("run0/g999")).toBe(false);
  });
});
