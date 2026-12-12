import {
  EngineLoadError,
  type CreateEngineOptions,
  type Engine,
  type EngineInfo,
} from "@poe2/engine-wasm";
import { describe, expect, it, vi } from "vitest";

import { loadEngine, type CreateEngine } from "./engine-loader.ts";

const files = { wasmUrl: "/e.wasm", scriptUrl: "/e.mjs", tableUrl: "/t.bin" };

function fakeEngine(options: CreateEngineOptions): Engine {
  const sevenBySeven = options.boardSizes?.includes(7) ?? true;
  return {
    info: {
      threads: sevenBySeven ? Math.min(options.threads ?? 1, 8) : 1,
      hashMb: sevenBySeven ? (options.hashMb ?? 64) : 0,
      maxThreads: 8,
    } as EngineInfo,
    analyze: vi.fn(),
    reset: vi.fn(),
    dispose: vi.fn(),
  };
}

function loadError(code: EngineLoadError["code"]): EngineLoadError {
  return Object.assign(new EngineLoadError("refused"), { code });
}

/** A createEngine that refuses its first `refusals.length` calls with those errors. */
function creating(...refusals: Error[]) {
  return vi.fn<CreateEngine>((options = {}) => {
    const refusal = refusals.shift();
    return refusal === undefined ? Promise.resolve(fakeEngine(options)) : Promise.reject(refusal);
  });
}

describe("loadEngine", () => {
  it("creates the 7×7 engine with the threads and table asked for", async () => {
    const create = creating();

    const { loaded } = await loadEngine(7, { threads: 4, hashMb: 256 }, files, create);

    expect(create).toHaveBeenCalledExactlyOnceWith({
      wasmUrl: "/e.wasm",
      scriptUrl: "/e.mjs",
      boardSizes: [7],
      threads: 4,
      hashMb: 256,
    });
    expect(loaded).toEqual({ threads: 4, hashMb: 256, maxThreads: 8, fallback: null });
  });

  it("creates the 5×5 engine with its table and neither option", async () => {
    const create = creating();

    const { loaded } = await loadEngine(5, { threads: 4, hashMb: 256 }, files, create);

    expect(create).toHaveBeenCalledExactlyOnceWith({
      wasmUrl: "/e.wasm",
      tableUrl: "/t.bin",
      boardSizes: [5],
    });
    expect(loaded).toEqual({ threads: 1, hashMb: 0, maxThreads: 8, fallback: null });
  });

  it("creates a 7×7 engine that searches by MCTS when asked, and names minimax never", async () => {
    const create = creating();

    await loadEngine(7, { threads: 1, hashMb: 64, search: "mcts" }, files, create);
    await loadEngine(7, { threads: 1, hashMb: 64, search: "minimax" }, files, create);

    expect(create.mock.calls[0]?.[0]).toMatchObject({ boardSizes: [7], search: "mcts" });
    expect(create.mock.calls[1]?.[0]).not.toHaveProperty("search");
  });

  it("creates the 3×3 engine with neither a table to download nor either option", async () => {
    const create = creating();

    const { loaded } = await loadEngine(3, { threads: 4, hashMb: 256 }, files, create);

    expect(create).toHaveBeenCalledExactlyOnceWith({ wasmUrl: "/e.wasm", boardSizes: [3] });
    expect(loaded).toEqual({ threads: 1, hashMb: 0, maxThreads: 8, fallback: null });
  });

  it("falls back to one thread when the threads' Workers do not start", async () => {
    const create = creating(loadError("threads_failed"));

    const { loaded } = await loadEngine(7, { threads: 4, hashMb: 256 }, files, create);

    expect(create).toHaveBeenLastCalledWith(expect.objectContaining({ threads: 1, hashMb: 256 }));
    expect(loaded).toEqual({ threads: 1, hashMb: 256, maxThreads: 8, fallback: "threads_failed" });
  });

  it("falls back to one thread and a 16 MiB table when the memory is refused", async () => {
    const create = creating(loadError("out_of_memory"));

    const { loaded } = await loadEngine(7, { threads: 8, hashMb: 1024 }, files, create);

    expect(create).toHaveBeenLastCalledWith(expect.objectContaining({ threads: 1, hashMb: 16 }));
    expect(loaded.fallback).toBe("out_of_memory");
  });

  it("keeps a smaller table when the memory is refused on several threads", async () => {
    const create = creating(loadError("out_of_memory"));

    await loadEngine(7, { threads: 4, hashMb: 8 }, files, create);

    expect(create).toHaveBeenLastCalledWith(expect.objectContaining({ threads: 1, hashMb: 8 }));
  });

  it("rejects when there is nothing smaller to try, or the browser cannot run the engine", async () => {
    await expect(
      loadEngine(7, { threads: 1, hashMb: 16 }, files, creating(loadError("out_of_memory"))),
    ).rejects.toMatchObject({ code: "out_of_memory" });
    await expect(
      loadEngine(7, { threads: 4, hashMb: 64 }, files, creating(loadError("unsupported_browser"))),
    ).rejects.toMatchObject({ code: "unsupported_browser" });
    await expect(
      loadEngine(5, { threads: 4, hashMb: 64 }, files, creating(loadError("out_of_memory"))),
    ).rejects.toMatchObject({ code: "out_of_memory" });
  });
});
