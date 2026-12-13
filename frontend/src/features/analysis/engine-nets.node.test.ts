import createEngine from "@poe2/engine-wasm";
import { describe, expect, it } from "vitest";

import { ENGINE_NETS } from "./engine-nets.ts";

describe("minimax's nets in the installed engine", () => {
  it("lists the engine's own net as the one built in, needing no file", async () => {
    const engine = await createEngine();
    try {
      expect(ENGINE_NETS.filter((net) => net.url === null)).toEqual([
        expect.objectContaining({ name: engine.info.net.name, sha256: engine.info.net.sha256 }),
      ]);
    } finally {
      engine.dispose();
    }
  });
});
