import type { AnalysisRequest, AnalysisResponse, AnalysisSuccess, Search } from "@poe2/engine-wasm";

import type { HashMb } from "./analysis-settings.ts";

/**
 * What a 7×7 engine is created with. They are fixed for the engine's life, so
 * changing any means a new engine. The 3×3 and 5×5 engines ignore them.
 */
export interface EngineOptions {
  readonly threads: number;
  readonly hashMb: HashMb;
  /** How the 7×7 board is searched: minimax, the default, or MCTS. */
  readonly search?: Search;
  /**
   * The net the search judges positions with, by name, from that search's
   * nets: its strongest when left out, or when it names none offered.
   */
  readonly net?: string;
}

/** Why an engine has less than its options asked for. */
export type EngineFallback = "threads_failed" | "out_of_memory";

/** What the Worker's engine really has, from `engine.info`. */
export interface LoadedEngine {
  readonly threads: number;
  /** MiB; 0 for an engine without the 7×7 board. */
  readonly hashMb: number;
  /** The most threads this browser and page allow. */
  readonly maxThreads: number;
  readonly fallback: EngineFallback | null;
}

export type EngineWorkerCommand = {
  readonly type: "analyze";
  readonly requestId: number;
  readonly request: AnalysisRequest;
  readonly engine: EngineOptions;
};

export type EngineWorkerEvent =
  | {
      /** Sent once the Worker has created an engine, before the request that needed it starts. */
      readonly type: "loaded";
      readonly requestId: number;
      readonly engine: LoadedEngine;
      /**
       * The 7×7 engine's `stopSignal`, in which the page stores a new value to
       * stop a search; null for the solved boards, which finish at once, and on
       * a page that is not cross-origin isolated, which cannot receive it.
       */
      readonly stopSignal: Int32Array | null;
    }
  | { readonly type: "started"; readonly requestId: number }
  | {
      readonly type: "progress";
      readonly requestId: number;
      readonly update: AnalysisSuccess;
      /** Monotonic wall time since the synchronous search started in the Worker. */
      readonly elapsedMs: number;
    }
  | {
      readonly type: "result";
      readonly requestId: number;
      readonly response: AnalysisResponse;
      /** Monotonic wall time the whole search took in the Worker. */
      readonly elapsedMs: number;
    }
  | {
      readonly type: "failure";
      readonly requestId: number;
      readonly message: string;
    };
