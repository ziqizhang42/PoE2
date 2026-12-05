import createEngine, { EngineLoadError, TableLoadError, type BoardSize } from "@poe2/engine-wasm";
import wasmUrl from "@poe2/engine-wasm/poe2-engine.wasm?url";
import tableUrl from "@poe2/engine-wasm/poe2-table-5x5.bin?url";

import type { EngineWorkerCommand, EngineWorkerEvent } from "./engine-worker-protocol.ts";

interface EngineWorkerScope {
  onmessage: ((event: MessageEvent<EngineWorkerCommand>) => void) | null;
  postMessage(message: EngineWorkerEvent): void;
}

const workerScope = self as unknown as EngineWorkerScope;
let enginePromise: ReturnType<typeof createEngine> | null = null;

workerScope.onmessage = (event) => {
  if (event.data.type === "analyze") {
    void analyze(event.data);
  }
};

async function analyze(command: EngineWorkerCommand): Promise<void> {
  try {
    // Each Worker serves one board size, so the first request says which
    // engine to load. Only the 5×5 engine downloads the table.
    enginePromise ??= loadEngine(command.request.boardSize ?? 7);
    const engine = await enginePromise;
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

    workerScope.postMessage({ type: "result", requestId: command.requestId, response });
  } catch (error) {
    enginePromise = null;
    workerScope.postMessage({
      type: "failure",
      requestId: command.requestId,
      message: errorMessage(error),
    });
  }
}

function loadEngine(boardSize: BoardSize): ReturnType<typeof createEngine> {
  return createEngine({ wasmUrl, tableUrl, boardSizes: [boardSize] });
}

function errorMessage(error: unknown): string {
  if (error instanceof EngineLoadError) {
    return "This browser is too old to run the analysis engine. Update it to analyze positions.";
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
