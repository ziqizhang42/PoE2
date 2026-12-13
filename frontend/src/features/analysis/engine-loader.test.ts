import {
  EngineLoadError,
  type CreateEngineOptions,
  type Engine,
  type EngineInfo,
} from "@poe2/engine-wasm";
import { describe, expect, it, vi } from "vitest";

import { loadEngine, NetUnavailableError, type CreateEngine } from "./engine-loader.ts";
import { ENGINE_NETS, NO_NET, SEARCH_NETS } from "./engine-nets.ts";

const BUILT_IN = ENGINE_NETS[0];
const MCTS_BUILT_IN = SEARCH_NETS.mcts[0];
/** A net the package ships as a file of its own. */
const OTHER = ENGINE_NETS.find((net) => net.url !== null) ?? BUILT_IN;
const OTHER_SHA256 = OTHER.sha256 ?? "";
const files = { wasmUrl: "/e.wasm", scriptUrl: "/e.mjs", tableUrl: "/t.bin" };
const disposed = vi.fn();

/** A net file whose bytes are the SHA-256 a fake engine reports for it. */
function netFile(sha256: string): ArrayBuffer {
  return new TextEncoder().encode(sha256).buffer;
}

/**
 * An engine created with `options`: one reporting the net and the evaluator it
 * was given, or, when it `ignoresEvaluator`, judging with the net regardless.
 */
function fakeEngine(options: CreateEngineOptions, ignoresEvaluator = false): Engine {
  const sevenBySeven = options.boardSizes?.includes(7) ?? true;
  const net = options.net as ArrayBuffer | undefined;
  const mcts = options.search === "mcts";
  const withNet = mcts ? "policy-value" : "pattern-gain";
  const evaluator = ignoresEvaluator ? withNet : (options.evaluator ?? withNet);
  return {
    info: {
      evaluator,
      threads: sevenBySeven ? Math.min(options.threads ?? 1, 8) : 1,
      hashMb: sevenBySeven ? (options.hashMb ?? 64) : 0,
      maxThreads: 8,
      net: {
        name: "",
        id: "",
        design: "",
        sha256:
          net === undefined
            ? (mcts ? MCTS_BUILT_IN : BUILT_IN).sha256
            : new TextDecoder().decode(net),
      },
    } as EngineInfo,
    stopSignal: new Int32Array(1),
    analyze: vi.fn(),
    reset: vi.fn(),
    dispose: disposed,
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

  it("judges with the built-in net without downloading anything", async () => {
    const create = creating();
    const fetchNet = vi.fn();

    await loadEngine(7, { threads: 1, hashMb: 64, net: BUILT_IN.name }, files, create, fetchNet);
    await loadEngine(7, { threads: 1, hashMb: 64, net: "no/such" }, files, create, fetchNet);

    expect(fetchNet).not.toHaveBeenCalled();
    expect(create.mock.calls[0]?.[0]).not.toHaveProperty("net");
    expect(create.mock.calls[1]?.[0]).not.toHaveProperty("net");
  });

  it("downloads another net's file and creates the engine with it, on a fallback too", async () => {
    const create = creating(loadError("threads_failed"));
    const fetchNet = vi.fn(() => Promise.resolve(netFile(OTHER_SHA256)));

    await loadEngine(7, { threads: 4, hashMb: 64, net: OTHER.name }, files, create, fetchNet);

    expect(OTHER.url).not.toBeNull();
    expect(fetchNet).toHaveBeenCalledExactlyOnceWith(OTHER.url);
    expect(create).toHaveBeenCalledTimes(2);
    expect(create).toHaveBeenLastCalledWith(
      expect.objectContaining({ threads: 1, net: netFile(OTHER_SHA256) }),
    );
  });

  it("gives MCTS a net of its own, its strongest for one of minimax's", async () => {
    const create = creating();
    const fetchNet = vi.fn();

    await loadEngine(
      7,
      { threads: 1, hashMb: 64, search: "mcts", net: OTHER.name },
      files,
      create,
      fetchNet,
    );

    // MCTS's strongest net is built in, so nothing is downloaded or given.
    expect(fetchNet).not.toHaveBeenCalled();
    expect(create.mock.calls[0]?.[0]).toMatchObject({ search: "mcts" });
    expect(create.mock.calls[0]?.[0]).not.toHaveProperty("net");
    expect(create.mock.calls[0]?.[0]).not.toHaveProperty("evaluator");
  });

  it("asks the engine to judge without a net when no net is chosen, and checks it does", async () => {
    const create = creating();
    const fetchNet = vi.fn();

    await loadEngine(7, { threads: 1, hashMb: 64, net: NO_NET }, files, create, fetchNet);
    await loadEngine(
      7,
      { threads: 1, hashMb: 64, search: "mcts", net: NO_NET },
      files,
      create,
      fetchNet,
    );

    expect(fetchNet).not.toHaveBeenCalled();
    expect(create.mock.calls[0]?.[0]).toMatchObject({ evaluator: "two-ply-closure" });
    expect(create.mock.calls[0]?.[0]).not.toHaveProperty("net");
    // MCTS without a net plays random games out, as it did through the engine's 0.16.0.
    expect(create.mock.calls[1]?.[0]).toMatchObject({
      search: "mcts",
      evaluator: "random-playouts",
    });
    expect(create.mock.calls[1]?.[0]).not.toHaveProperty("net");

    disposed.mockClear();
    const withNet = vi.fn<CreateEngine>((options = {}) =>
      Promise.resolve(fakeEngine(options, true)),
    );
    await expect(
      loadEngine(7, { threads: 1, hashMb: 64, net: NO_NET }, files, withNet, fetchNet),
    ).rejects.toEqual(new NetUnavailableError(NO_NET, "wrong_evaluator"));
    expect(disposed).toHaveBeenCalledOnce();
  });

  it("refuses a net whose file does not download, or holds another net", async () => {
    disposed.mockClear();
    await expect(
      loadEngine(7, { threads: 1, hashMb: 64, net: OTHER.name }, files, creating(), () =>
        Promise.reject(new Error("offline")),
      ),
    ).rejects.toEqual(new NetUnavailableError(OTHER.name, "download_failed"));
    expect(disposed).not.toHaveBeenCalled();

    await expect(
      loadEngine(7, { threads: 1, hashMb: 64, net: OTHER.name }, files, creating(), () =>
        Promise.resolve(netFile("another-sha")),
      ),
    ).rejects.toMatchObject({ name: "NetUnavailableError", net: OTHER.name, code: "wrong_net" });
    expect(disposed).toHaveBeenCalledOnce();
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
