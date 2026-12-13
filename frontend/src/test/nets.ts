import type * as EngineNets from "../features/analysis/engine-nets.ts";

/** A net besides the built-in one, as a package that ships its file would list it. */
export const SECOND_NET: EngineNets.EngineNet = {
  name: "run1/g001",
  sha256: "g001-sha",
  url: "/nets/run1-g001.poe2net",
  strength: "Scored 68% against run1/g000.",
};

/**
 * `engine-nets.ts` offering `SECOND_NET` after its own, for `vi.mock`:
 *
 *     vi.mock("./engine-nets.ts", async (original) =>
 *       (await import("../../test/nets.ts")).withSecondNet(await original()));
 *
 * The test setup loads the engine settings, and with them the real list, so a
 * test of anything they reach imports it afresh after `vi.resetModules()`.
 */
export function withSecondNet(actual: typeof EngineNets): typeof EngineNets {
  const nets: readonly [EngineNets.EngineNet, ...EngineNets.EngineNet[]] = [
    ...actual.ENGINE_NETS,
    SECOND_NET,
  ];
  return {
    ...actual,
    ENGINE_NETS: nets,
    isEngineNet: (value: unknown): value is string => nets.some((net) => net.name === value),
    engineNet: (name) => nets.find((net) => net.name === name) ?? nets[0],
  };
}
