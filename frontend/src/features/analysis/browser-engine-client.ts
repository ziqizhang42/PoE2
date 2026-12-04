import type {
  EngineBoardSize,
  EngineRequest,
  EngineResponse,
  EngineSuccess,
} from "./engine-contract.ts";
import type { EngineWorkerCommand, EngineWorkerEvent } from "./engine-worker-protocol.ts";

export interface EngineSearchCallbacks {
  readonly onStarted: () => void;
  readonly onProgress: (update: EngineSuccess, elapsedMs: number) => void;
  readonly onResult: (response: EngineResponse) => void;
  readonly onFailure: (message: string) => void;
}

export interface EngineSearchHandle {
  cancel(): void;
}

export interface AnalysisEngineClient {
  analyze(request: EngineRequest, callbacks: EngineSearchCallbacks): EngineSearchHandle;
}

interface Search {
  readonly requestId: number;
  readonly request: EngineRequest;
  readonly callbacks: EngineSearchCallbacks;
}

type WorkerFactory = () => Worker;

/**
 * Owns the analysis Workers for this tab: one engine per board size, each
 * started the first time its board is analyzed, and one live search at a time.
 */
export class BrowserEngineClient implements AnalysisEngineClient {
  readonly #createWorker: WorkerFactory;
  readonly #engines = new Map<EngineBoardSize, EngineWorker>();
  #current: { readonly engine: EngineWorker; readonly requestId: number } | null = null;
  #nextRequestId = 1;

  constructor(createWorker: WorkerFactory = createBrowserWorker) {
    this.#createWorker = createWorker;
  }

  analyze(request: EngineRequest, callbacks: EngineSearchCallbacks): EngineSearchHandle {
    if (this.#current !== null) {
      this.#current.engine.cancel(this.#current.requestId);
    }

    const requestId = this.#nextRequestId;
    this.#nextRequestId += 1;
    const engine = this.#engineFor(request.boardSize ?? 7);
    this.#current = { engine, requestId };
    engine.start({ requestId, request, callbacks });

    return {
      cancel: () => {
        engine.cancel(requestId);
      },
    };
  }

  /**
   * Ends every engine, so their memory is freed and nothing they were doing
   * carries on. The live search, if there is one, starts again on a new engine.
   */
  restart(): void {
    for (const engine of this.#engines.values()) {
      engine.restart();
    }
  }

  dispose(): void {
    this.#current = null;
    for (const engine of this.#engines.values()) {
      engine.dispose();
    }
    this.#engines.clear();
  }

  #engineFor(boardSize: EngineBoardSize): EngineWorker {
    let engine = this.#engines.get(boardSize);
    if (engine === undefined) {
      // A 7×7 search runs to a time limit that can be hours away, so ending its
      // Worker is the way to stop it, and a new 7×7 engine is ready at once.
      // The 5×5 engine takes seconds to unpack its table but answers any
      // position in seconds, so a search it no longer needs is left to finish.
      engine = new EngineWorker(this.#createWorker, boardSize === 7);
      this.#engines.set(boardSize, engine);
    }
    return engine;
  }
}

/** One Worker, holding one engine, that runs one search at a time. */
class EngineWorker {
  readonly #createWorker: WorkerFactory;
  readonly #endsToCancel: boolean;
  #worker: Worker | null = null;
  /** The search whose callbacks are live, whether it is running or waiting. */
  #active: Search | null = null;
  /** The request the Worker is busy with, wanted or not. */
  #running: number | null = null;
  /** The search to send once the Worker is free. */
  #waiting: Search | null = null;

  constructor(createWorker: WorkerFactory, endsToCancel: boolean) {
    this.#createWorker = createWorker;
    this.#endsToCancel = endsToCancel;
  }

  start(search: Search): void {
    this.#active = search;
    if (this.#running === null) {
      this.#send(search);
    } else {
      this.#waiting = search;
    }
  }

  cancel(requestId: number): void {
    if (this.#active?.requestId !== requestId) {
      return;
    }
    this.#active = null;
    if (this.#waiting?.requestId === requestId) {
      this.#waiting = null;
    }
    if (this.#endsToCancel) {
      // analyze() is synchronous inside the Worker, so ending it is the only
      // way to interrupt a deadline that has not expired yet.
      this.#stop();
    }
  }

  restart(): void {
    this.#stop();
    if (this.#active !== null) {
      this.#send(this.#active);
    }
  }

  dispose(): void {
    this.#active = null;
    this.#stop();
  }

  #send(search: Search): void {
    try {
      const worker = this.#worker ?? this.#startWorker();
      const command: EngineWorkerCommand = {
        type: "analyze",
        requestId: search.requestId,
        request: search.request,
      };
      worker.postMessage(command);
      this.#running = search.requestId;
      this.#waiting = null;
    } catch (error) {
      this.#failActive(workerFailureMessage(error));
    }
  }

  #startWorker(): Worker {
    const worker = this.#createWorker();
    worker.onmessage = (event: MessageEvent<EngineWorkerEvent>) => {
      this.#receive(event.data);
    };
    worker.onerror = (event) => {
      event.preventDefault();
      this.#failActive(
        event.message.length > 0
          ? `The analysis Worker crashed: ${event.message}`
          : "The analysis Worker crashed.",
      );
    };
    worker.onmessageerror = () => {
      this.#failActive("The browser could not read a response from the analysis Worker.");
    };
    this.#worker = worker;
    return worker;
  }

  #receive(event: EngineWorkerEvent): void {
    if (
      (event.type === "result" || event.type === "failure") &&
      event.requestId === this.#running
    ) {
      this.#running = null;
    }

    const active = this.#active;
    if (active?.requestId === event.requestId) {
      switch (event.type) {
        case "started":
          active.callbacks.onStarted();
          break;
        case "progress":
          active.callbacks.onProgress(event.update, event.elapsedMs);
          break;
        case "result":
          this.#active = null;
          active.callbacks.onResult(event.response);
          break;
        case "failure":
          this.#failActive(event.message);
          break;
      }
    }

    if (this.#running === null && this.#waiting !== null) {
      this.#send(this.#waiting);
    }
  }

  #failActive(message: string): void {
    const active = this.#active;
    this.#active = null;
    this.#stop();
    active?.callbacks.onFailure(message);
  }

  #stop(): void {
    this.#running = null;
    this.#waiting = null;
    if (this.#worker === null) {
      return;
    }
    this.#worker.onmessage = null;
    this.#worker.onerror = null;
    this.#worker.onmessageerror = null;
    this.#worker.terminate();
    this.#worker = null;
  }
}

function createBrowserWorker(): Worker {
  return new Worker(new URL("./engine-analysis.worker.ts", import.meta.url), {
    name: "poe2-analysis-engine",
    type: "module",
  });
}

function workerFailureMessage(error: unknown): string {
  return error instanceof Error && error.message.length > 0
    ? `The analysis Worker could not start: ${error.message}`
    : "The analysis Worker could not start.";
}

export const browserEngineClient = new BrowserEngineClient();

if (import.meta.hot !== undefined) {
  import.meta.hot.dispose(() => {
    browserEngineClient.dispose();
  });
}
