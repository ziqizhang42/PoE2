import createEngine from "@poe2/engine-wasm";
import { describe, expect, it } from "vitest";

/**
 * What the client's stops rest on, in the installed engine: a new engine's
 * signal holds 0, so a search sent with 0 before the page has the signal runs,
 * and storing another value stops it at once, keeping the engine.
 */
describe("stopping a search in the installed engine", () => {
  it("runs a search sent with a new engine's 0 until another value is stored", async () => {
    const engine = await createEngine();
    try {
      expect(Atomics.load(engine.stopSignal, 0)).toBe(0);
      let depths = 0;
      const started = performance.now();
      const stopped = engine.analyze(
        { moves: [], searchTimeMs: 30_000, stopId: 0 },
        {
          onProgress() {
            depths += 1;
            if (depths === 2) {
              Atomics.store(engine.stopSignal, 0, 1);
            }
          },
        },
      );
      expect(stopped.ok).toBe(true);
      expect(performance.now() - started).toBeLessThan(10_000);

      // The engine searches on for the next value.
      const next = engine.analyze({ moves: ["d4"], searchTimeMs: 200, stopId: 1 });
      expect(next.ok).toBe(true);
    } finally {
      engine.dispose();
    }
  });
});
