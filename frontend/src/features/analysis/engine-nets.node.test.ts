import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

import createEngine, { nets } from "@poe2/engine-wasm";
import { describe, expect, it } from "vitest";

import { ENGINE_NETS, NO_NET } from "./engine-nets.ts";

const require = createRequire(import.meta.url);

/** The bytes of a net's file in the installed package. */
async function netFile(file: string): Promise<ArrayBuffer> {
  const bytes = await readFile(require.resolve(`@poe2/engine-wasm/${file.replace(/^\.\//u, "")}`));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

describe("minimax's nets in the installed engine", () => {
  it("offers every net the package ships, strongest first, and then no net", () => {
    expect(ENGINE_NETS.map((net) => net.name)).toEqual([...nets.map((net) => net.name), NO_NET]);
  });

  it("lists the engine's own net as the one built in, needing no file", async () => {
    const engine = await createEngine();
    try {
      expect(ENGINE_NETS.filter((net) => net.url === null && net.sha256 !== null)).toEqual([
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
    for (const net of ENGINE_NETS.filter((listed) => listed.url !== null)) {
      const file = nets.find((packaged) => packaged.name === net.name)?.file;
      if (file === undefined || file === null) {
        throw new Error(`The package lists no file for ${net.name}.`);
      }
      const engine = await createEngine({ net: await netFile(file) });
      try {
        expect(engine.info.net).toMatchObject({ name: net.name, sha256: net.sha256 });
        expect(engine.info.evaluator).toBe(net.evaluator);
      } finally {
        engine.dispose();
      }
    }
  });

  it("searches with no net by its evaluator, reported as asked", async () => {
    const noNet = ENGINE_NETS.find((net) => net.name === NO_NET);
    expect(noNet).toMatchObject({ sha256: null, url: null });
    const engine = await createEngine({ evaluator: noNet?.evaluator ?? "pattern-gain" });
    try {
      expect(engine.info.evaluator).toBe("two-ply-closure");
      const result = engine.analyze({ moves: ["d4"], maxNodes: 20_000 });
      expect(result.ok).toBe(true);
    } finally {
      engine.dispose();
    }
  });
});
