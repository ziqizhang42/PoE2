import {
  EngineLoadError,
  NetLoadError,
  TableLoadError,
  type BoardSize,
  type Engine,
} from "@poe2/engine-wasm";
import scriptUrl from "@poe2/engine-wasm/poe2-engine.mjs?url";
import wasmUrl from "@poe2/engine-wasm/poe2-engine.wasm?url";
import tableUrl from "@poe2/engine-wasm/poe2-table-5x5.bin?url";

import { engineIdentity } from "./analysis-settings.ts";
import { loadEngine, NetUnavailableError } from "./engine-loader.ts";
import { engineNet, type EngineNet } from "./engine-nets.ts";
import type { EngineWorkerCommand, EngineWorkerEvent } from "./engine-worker-protocol.ts";

interface EngineWorkerScope {
  onmessage: ((event: MessageEvent<EngineWorkerCommand>) => void) | null;
  postMessage(message: EngineWorkerEvent): void;
}

const workerScope = self as unknown as EngineWorkerScope;
const files = { wasmUrl, scriptUrl, tableUrl };
/** The engine this Worker holds, keyed by what it was created with. */
let current: { readonly key: string; readonly engine: Promise<Engine> } | null = null;

workerScope.onmessage = (event) => {
  if (event.data.type === "analyze") {
    void analyze(event.data);
  }
};

async function analyze(command: EngineWorkerCommand): Promise<void> {
  const boardSize = command.request.boardSize ?? 7;
  try {
    const engine = await engineFor(boardSize, command);
    workerScope.postMessage({ type: "started", requestId: command.requestId });
    const startedAt = performance.now();

    const response = engine.analyze(command.request, {
      onProgress(update) {
        workerScope.postMessage({
          type: "progress",
          requestId: command.requestId,
          update,
          elapsedMs: performance.now() - startedAt,
        });
      },
    });

    workerScope.postMessage({
      type: "result",
      requestId: command.requestId,
      response,
      elapsedMs: performance.now() - startedAt,
    });
  } catch (error) {
    current = null;
    workerScope.postMessage({
      type: "failure",
      requestId: command.requestId,
      message: errorMessage(error, boardSize, engineNet(command.engine.net, command.engine.search)),
    });
  }
}

/**
 * Each Worker serves one board size, so the first request says which engine to
 * load. Only the 5×5 engine downloads a table: the 3×3 one is in the WASM.
 * The search, net, threads and table size are fixed when a 7×7 engine is created:
 * the client starts a new Worker when they change, and an engine created with
 * others is replaced here as well. The solved boards use none of them.
 */
function engineFor(boardSize: BoardSize, command: EngineWorkerCommand): Promise<Engine> {
  const { threads, hashMb } = command.engine;
  const key =
    boardSize === 7
      ? `7/${engineIdentity(command.engine)}/${String(threads)}/${String(hashMb)}`
      : String(boardSize);
  if (current?.key === key) {
    return current.engine;
  }

  const previous = current?.engine;
  const engine = (async () => {
    // Free the old engine's memory before asking for the new one's.
    (await previous?.catch(() => null))?.dispose();
    const loaded = await loadEngine(boardSize, command.engine, files);
    const event = { type: "loaded", requestId: command.requestId, engine: loaded.loaded } as const;
    try {
      workerScope.postMessage({
        ...event,
        stopSignal: boardSize === 7 ? loaded.engine.stopSignal : null,
      });
    } catch {
      // Shared memory goes only to a cross-origin isolated page, which this is
      // not, so the page stops a search by ending this Worker instead.
      workerScope.postMessage({ ...event, stopSignal: null });
    }
    return loaded.engine;
  })();
  current = { key, engine };
  return engine;
}

function errorMessage(error: unknown, boardSize: BoardSize, net: EngineNet): string {
  if (error instanceof EngineLoadError) {
    switch (error.code) {
      case "unsupported_browser":
        return "This browser is too old to run the analysis engine. Update it to analyze positions.";
      case "out_of_memory":
        return boardSize === 7
          ? "The browser would not give the analysis engine the memory it needs. Close other tabs, or choose a smaller table in the engine settings."
          : "The browser would not give the analysis engine the memory it needs. Close other tabs and try again.";
      case "threads_failed":
        return "The browser would not start the analysis engine's threads. Choose one thread in the engine settings.";
    }
  }
  if (error instanceof NetUnavailableError) {
    switch (error.code) {
      case "download_failed":
        return `The analysis engine could not download the net ${error.net}. Check the connection and try again.`;
      case "wrong_net":
        return `The file of the net ${error.net} holds another net, so the engine will not use it.`;
      case "wrong_evaluator":
        return `The analysis engine would not judge positions as ${net.label} asks. Choose another net in the engine settings.`;
    }
  }
  if (error instanceof NetLoadError) {
    return `The analysis engine cannot use the net ${net.name}: ${error.reason}.`;
  }
  if (error instanceof TableLoadError) {
    return error.code === "table_unavailable"
      ? "The analysis engine could not download its 5×5 table. Check the connection and try again."
      : "The analysis engine's 5×5 table is damaged, so it cannot analyze this board.";
  }
  return error instanceof Error && error.message.length > 0
    ? `The analysis engine failed: ${error.message}`
    : "The analysis engine failed unexpectedly.";
}
