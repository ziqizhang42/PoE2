import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

import createEngine, { mctsNets, nets, type Search } from "@poe2/engine-wasm";
import { describe, expect, it } from "vitest";

import { NO_NET, SEARCH_NETS } from "./engine-nets.ts";

const require = createRequire(import.meta.url);

/** The bytes of a net's file in the installed package. */
async function netFile(file: string): Promise<ArrayBuffer> {
  const bytes = await readFile(require.resolve(`@poe2/engine-wasm/${file.replace(/^\.\//u, "")}`));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

const MANIFESTS = { minimax: nets, mcts: mctsNets } as const;

describe.each(["minimax", "mcts"] as const satisfies readonly Search[])(
  "%s's nets in the installed engine",
  (search) => {
    const manifest = MANIFESTS[search];
    const offered = SEARCH_NETS[search];
    // Minimax is the engine's default search.
    const searching = search === "mcts" ? { search } : {};

    it("offers every net the package ships, strongest first, and then no net", () => {
      expect(offered.map((net) => net.name)).toEqual([...manifest.map((net) => net.name), NO_NET]);
    });

    it("lists the engine's own net as the one built in, needing no file", async () => {
      const engine = await createEngine(searching);
      try {
        expect(offered.filter((net) => net.url === null && net.sha256 !== null)).toEqual([
          expect.objectContaining({
            name: engine.info.net.name,
            evaluator: engine.info.evaluator,
            sha256: engine.info.net.sha256,
          }),
        ]);
      } finally {
        engine.dispose();
      }
    });

    it("loads each other net from its file as the net listed", async () => {
      for (const net of offered.filter((listed) => listed.url !== null)) {
        const file = manifest.find((packaged) => packaged.name === net.name)?.file;
        if (file === undefined || file === null) {
          throw new Error(`The package lists no file for ${net.name}.`);
        }
        const engine = await createEngine({ ...searching, net: await netFile(file) });
        try {
          expect(engine.info.net).toMatchObject({ name: net.name, sha256: net.sha256 });
          expect(engine.info.evaluator).toBe(net.evaluator);
        } finally {
          engine.dispose();
        }
      }
    });

    it("searches with no net by its evaluator, reported as asked", async () => {
      const noNet = offered.at(-1);
      if (noNet === undefined) {
        throw new Error(`No net is offered for ${search}.`);
      }
      expect(noNet).toMatchObject({ name: NO_NET, sha256: null, url: null });
      const engine = await createEngine({ ...searching, evaluator: noNet.evaluator });
      try {
        expect(engine.info.evaluator).toBe(noNet.evaluator);
        const result = engine.analyze({ moves: ["d4"], maxNodes: 5_000 });
        expect(result.ok).toBe(true);
      } finally {
        engine.dispose();
      }
    });
  },
);

describe("MCTS's net in the installed engine", () => {
  it("gives a chance to win for each line and no margin", async () => {
    const engine = await createEngine({ search: "mcts" });
    try {
      const result = engine.analyze({ moves: ["d4"], maxNodes: 2_000, multiPv: 2 });
      if (!result.ok) {
        throw new Error(`The search failed: ${result.error.code}`);
      }
      expect(result.evaluationHalfPoints).toBeNull();
      for (const line of result.lines) {
        expect(line.evaluationHalfPoints).toBeNull();
        expect(line.winRate).toBeGreaterThan(0);
        expect(line.winRate).toBeLessThan(1);
      }
    } finally {
      engine.dispose();
    }
  });
});
