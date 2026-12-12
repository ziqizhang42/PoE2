import createEngine, { EngineLoadError, type BoardSize, type Engine } from "@poe2/engine-wasm";

import type { HashMb } from "./analysis-settings.ts";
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

  // Minimax is the package's default, so only MCTS is named.
  const search = options.search === "mcts" ? { search: "mcts" as const } : {};
  const sevenBySeven = (threads: number, hashMb: HashMb) =>
    create({
      wasmUrl: files.wasmUrl,
      scriptUrl: files.scriptUrl,
      boardSizes: [7],
      threads,
      hashMb,
      ...search,
    });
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
