import createEngine, {
  EngineLoadError,
  type BoardSize,
  type CreateEngineOptions,
  type Engine,
} from "@poe2/engine-wasm";

import type { HashMb } from "./analysis-settings.ts";
import { engineNet, type EngineNet } from "./engine-nets.ts";
import type { EngineFallback, EngineOptions, LoadedEngine } from "./engine-worker-protocol.ts";

/** Where the browser fetches the engine's files: the bundler names them. */
export interface EngineFiles {
  readonly wasmUrl: string;
  /** `poe2-engine.mjs`, which each thread after the first runs as a Worker. */
  readonly scriptUrl: string;
  /** The 5×5 table. The 3×3 one is in the WASM. */
  readonly tableUrl: string;
}

export type CreateEngine = typeof createEngine;

/** Downloads a net's file. */
export type FetchNet = (url: string) => Promise<ArrayBuffer>;

/** A net minimax was asked to judge with, but could not have. */
export class NetUnavailableError extends Error {
  override readonly name = "NetUnavailableError";
  /** The net asked for. */
  readonly net: string;
  /**
   * Whether its file did not download, the engine loaded another net from it,
   * or, for no net, the engine judged with a net all the same.
   */
  readonly code: "download_failed" | "wrong_net" | "no_static_evaluator";

  constructor(net: string, code: NetUnavailableError["code"]) {
    super(
      code === "download_failed"
        ? `The net ${net} could not be downloaded.`
        : code === "wrong_net"
          ? `The file of the net ${net} holds another net.`
          : "The engine cannot search without a net.",
    );
    this.net = net;
    this.code = code;
  }
}

async function fetchNetFile(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`HTTP ${String(response.status)}`);
  }
  return response.arrayBuffer();
}

/** 0.8.0's table size: small enough for a device that refused the one asked for. */
const SMALL_HASH_MB: HashMb = 16;

/**
 * Creates the engine for one board. When the browser refuses what the options
 * ask for, a smaller engine is created instead, as the package advises: on one
 * thread when the threads' Workers do not start, and on one thread with a
 * 16 MiB table when the memory is refused. `loaded.fallback` says which.
 */
export async function loadEngine(
  boardSize: BoardSize,
  options: EngineOptions,
  files: EngineFiles,
  create: CreateEngine = createEngine,
  fetchNet: FetchNet = fetchNetFile,
): Promise<{ readonly engine: Engine; readonly loaded: LoadedEngine }> {
  // The solved boards search on one thread and have no 7×7 table.
  if (boardSize === 3) {
    // Its table is in the engine file, so it downloads nothing more.
    const engine = await create({ wasmUrl: files.wasmUrl, boardSizes: [3] });
    return { engine, loaded: describe(engine, null) };
  }
  if (boardSize === 5) {
    const engine = await create({
      wasmUrl: files.wasmUrl,
      tableUrl: files.tableUrl,
      boardSizes: [5],
    });
    return { engine, loaded: describe(engine, null) };
  }

  // Minimax is the package's default, so only MCTS is named; it reads no net.
  const mcts = options.search === "mcts";
  const net = mcts ? null : engineNet(options.net);
  const netFile =
    net === null || net.url === null ? null : await downloadNet(net.name, net.url, fetchNet);
  const sevenBySeven = async (threads: number, hashMb: HashMb) => {
    const engineOptions: WithEvaluator = {
      wasmUrl: files.wasmUrl,
      scriptUrl: files.scriptUrl,
      boardSizes: [7],
      threads,
      hashMb,
      ...(mcts ? { search: "mcts" as const } : {}),
      ...(netFile === null ? {} : { net: netFile }),
      ...(net?.sha256 === null ? { evaluator: "static" as const } : {}),
    };
    return checkedNet(await create(engineOptions), net);
  };
  try {
    const engine = await sevenBySeven(options.threads, options.hashMb);
    return { engine, loaded: describe(engine, null) };
  } catch (error) {
    const fallback = fallbackFor(error, options);
    if (fallback === null) {
      throw error;
    }
    const engine = await sevenBySeven(1, fallback.hashMb);
    return { engine, loaded: describe(engine, fallback.code) };
  }
}

async function downloadNet(name: string, url: string, fetchNet: FetchNet): Promise<ArrayBuffer> {
  try {
    return await fetchNet(url);
  } catch {
    throw new NetUnavailableError(name, "download_failed");
  }
}

/**
 * The engine's options with the evaluator, `"static"` for no net, which the
 * contract asked of the package; until its types have it, it is added here.
 */
type WithEvaluator = CreateEngineOptions & { readonly evaluator?: "static" };

/**
 * The engine, once it reports the net asked for: a file that holds another
 * net, or a built-in net other than the one listed, would put the wrong name
 * on its play, and so would a net where none was asked for.
 */
function checkedNet(engine: Engine, net: EngineNet | null): Engine {
  if (net === null) {
    return engine;
  }
  const { evaluator } = engine.info as { readonly evaluator?: string };
  const refusal =
    net.sha256 === null
      ? evaluator === "static"
        ? null
        : "no_static_evaluator"
      : engine.info.net.sha256 === net.sha256
        ? null
        : "wrong_net";
  if (refusal !== null) {
    engine.dispose();
    throw new NetUnavailableError(net.name, refusal);
  }
  return engine;
}

function fallbackFor(
  error: unknown,
  { threads, hashMb }: EngineOptions,
): { readonly code: EngineFallback; readonly hashMb: HashMb } | null {
  if (!(error instanceof EngineLoadError)) {
    return null;
  }
  if (error.code === "threads_failed" && threads > 1) {
    return { code: "threads_failed", hashMb };
  }
  if (error.code === "out_of_memory" && (threads > 1 || hashMb > SMALL_HASH_MB)) {
    return { code: "out_of_memory", hashMb: hashMb > SMALL_HASH_MB ? SMALL_HASH_MB : hashMb };
  }
  return null;
}

function describe({ info }: Engine, fallback: EngineFallback | null): LoadedEngine {
  return {
    threads: info.threads,
    hashMb: info.hashMb,
    maxThreads: info.maxThreads,
    fallback,
  };
}
