import type {
  AnalysisRequest,
  AnalysisResponse,
  AnalysisSuccess,
  BoardSize,
} from "@poe2/engine-wasm";

import { DEFAULT_ENGINE_SETTINGS, engineIdentity } from "./analysis-settings.ts";
import type {
  EngineOptions,
  EngineWorkerCommand,
  EngineWorkerEvent,
  LoadedEngine,
} from "./engine-worker-protocol.ts";

export interface EngineSearchCallbacks {
  readonly onStarted: () => void;
  readonly onProgress: (update: AnalysisSuccess, elapsedMs: number) => void;
  readonly onResult: (response: AnalysisResponse, elapsedMs: number) => void;
  readonly onFailure: (message: string) => void;
}

export interface EngineSearchHandle {
  cancel(): void;
}

export interface AnalysisEngineClient {
  analyze(request: AnalysisRequest, callbacks: EngineSearchCallbacks): EngineSearchHandle;
}

interface Search {
  readonly requestId: number;
  readonly request: AnalysisRequest;
  readonly callbacks: EngineSearchCallbacks;
}

type WorkerFactory = () => Worker;

export const DEFAULT_ENGINE_OPTIONS: EngineOptions = {
  threads: DEFAULT_ENGINE_SETTINGS.threads,
  hashMb: DEFAULT_ENGINE_SETTINGS.hashMb,
};

/**
 * Owns the analysis Workers for this tab: one engine per board size, each
 * started the first time its board is analyzed, and one live search at a time.
 * A 7×7 search no longer needed is stopped, and its engine kept with what it
 * searched.
 */
export class BrowserEngineClient implements AnalysisEngineClient {
  readonly #createWorker: WorkerFactory;
  readonly #engines = new Map<BoardSize, EngineWorker>();
  readonly #listeners = new Set<() => void>();
  #current: { readonly engine: EngineWorker; readonly requestId: number } | null = null;
  #nextRequestId = 1;
  #options: EngineOptions = DEFAULT_ENGINE_OPTIONS;
  #loaded: LoadedEngine | null = null;

  constructor(createWorker: WorkerFactory = createBrowserWorker) {
    this.#createWorker = createWorker;
  }

  /**
   * Sets the search, net, threads and table size of the 7×7 engine. An engine has
   * them for life, so a change ends the 7×7 engine; its live search, if it has
   * one, starts again on a new engine. The 3×3 and 5×5 engines have none of
   * them and carry on.
   */
  configure(options: EngineOptions): void {
    if (sameEngineOptions(options, this.#options)) {
      return;
    }
    this.#options = options;
    this.#publishLoaded(null);
    this.#engines.get(7)?.restart();
  }

  /**
   * What the latest 7×7 engine got for the current options, which can be less
   * than they ask; null until one has been created with them.
   */
  readonly loadedEngine = (): LoadedEngine | null => this.#loaded;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  analyze(request: AnalysisRequest, callbacks: EngineSearchCallbacks): EngineSearchHandle {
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

  #engineFor(boardSize: BoardSize): EngineWorker {
    let engine = this.#engines.get(boardSize);
    if (engine === undefined) {
      // A 7×7 search runs to a limit that can be hours away, so one no longer
      // needed is stopped. The 5×5 engine takes seconds to unpack its table
      // but answers any position in seconds, and the 3×3 one answers at once,
      // so a search a solved board no longer needs is left to finish.
      const sevenBySeven = boardSize === 7;
      engine = new EngineWorker({
        createWorker: this.#createWorker,
        stops: sevenBySeven,
        options: () => this.#options,
        onLoaded: sevenBySeven
          ? (loaded) => {
              this.#publishLoaded(loaded);
            }
          : () => {},
      });
      this.#engines.set(boardSize, engine);
    }
    return engine;
  }

  #publishLoaded(loaded: LoadedEngine | null): void {
    if (loaded === this.#loaded) {
      return;
    }
    this.#loaded = loaded;
    for (const listener of this.#listeners) {
      listener();
    }
  }
}

interface EngineWorkerSetup {
  readonly createWorker: WorkerFactory;
  /** Whether a search no longer needed is stopped, rather than left to finish. */
  readonly stops: boolean;
  /** Read for each search, so a new Worker gets the options current then. */
  readonly options: () => EngineOptions;
  readonly onLoaded: (loaded: LoadedEngine) => void;
}

/**
 * One Worker, holding one engine, that runs one search at a time. A search it
 * stops is stopped through the engine's stop signal, as the engine package
 * advises: each search runs while the signal holds a value of its own, stored
 * before the search is sent, so a stop stored before the search has started
 * still stops it, and never stops a later one. Until the Worker has posted the
 * signal, or where the page cannot receive it, a search is stopped by ending
 * the Worker, and its engine with it.
 */
class EngineWorker {
  readonly #setup: EngineWorkerSetup;
  #worker: Worker | null = null;
  /** The engine's stop signal, once the Worker has posted it. */
  #stopSignal: Int32Array | null = null;
  /**
   * The value the last search sent runs while the signal holds: before the
   * signal is posted, 0, which a new engine's holds.
   */
  #stopId = 0;
  /** The search whose callbacks are live, whether it is running or waiting. */
  #active: Search | null = null;
  /** The request the Worker is busy with, wanted or not. */
  #running: number | null = null;
  /** The search to send once the Worker is free. */
  #waiting: Search | null = null;

  constructor(setup: EngineWorkerSetup) {
    this.#setup = setup;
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
    if (!this.#setup.stops) {
      return;
    }
    if (this.#stopSignal === null) {
      // analyze() is synchronous inside the Worker, so with no signal to store
      // in, ending it is the only way to interrupt it.
      this.#stop();
    } else if (this.#running !== null) {
      // The search returns what it has within a millisecond, and the next is sent.
      this.#storeStopId();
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
        request: this.#setup.stops
          ? {
              ...search.request,
              stopId: this.#stopSignal === null ? this.#stopId : this.#storeStopId(),
            }
          : search.request,
        engine: this.#setup.options(),
      };
      worker.postMessage(command);
      this.#running = search.requestId;
      this.#waiting = null;
    } catch (error) {
      this.#failActive(workerFailureMessage(error));
    }
  }

  #startWorker(): Worker {
    const worker = this.#setup.createWorker();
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
    if (event.type === "loaded") {
      // A fact about the engine, whichever search it was created for.
      if (event.stopSignal !== null) {
        this.#stopSignal = event.stopSignal;
        this.#stopId = Atomics.load(event.stopSignal, 0);
      }
      this.#setup.onLoaded(event.engine);
      return;
    }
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
          active.callbacks.onResult(event.response, event.elapsedMs);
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

  /** Stores a new value in the stop signal, which stops the search running, and returns it. */
  #storeStopId(): number {
    // Wrapping keeps it a 32-bit integer, as the engine requires.
    this.#stopId = (this.#stopId + 1) | 0;
    if (this.#stopSignal !== null) {
      Atomics.store(this.#stopSignal, 0, this.#stopId);
    }
    return this.#stopId;
  }

  #stop(): void {
    this.#running = null;
    this.#waiting = null;
    this.#stopSignal = null;
    this.#stopId = 0;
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

function sameEngineOptions(left: EngineOptions, right: EngineOptions): boolean {
  return (
    left.threads === right.threads &&
    left.hashMb === right.hashMb &&
    engineIdentity(left) === engineIdentity(right)
  );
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
