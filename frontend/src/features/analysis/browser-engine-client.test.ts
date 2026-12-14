import { describe, expect, it, vi, type Mock } from "vitest";

import { engineSuccess } from "../../test/engine.ts";
import { BrowserEngineClient, type EngineSearchCallbacks } from "./browser-engine-client.ts";
import { DEFAULT_NET, ENGINE_NETS } from "./engine-nets.ts";
import type { EngineWorkerCommand, EngineWorkerEvent } from "./engine-worker-protocol.ts";

/** A net other than the strongest. */
const OTHER_NET = ENGINE_NETS[1]?.name ?? "";

class FakeWorker {
  onmessage: Worker["onmessage"] = null;
  onerror: Worker["onerror"] = null;
  onmessageerror: Worker["onmessageerror"] = null;
  readonly posted: EngineWorkerCommand[] = [];
  readonly terminate = vi.fn();

  postMessage(command: EngineWorkerCommand): void {
    this.posted.push(command);
  }

  emit(data: EngineWorkerEvent): void {
    this.onmessage?.call(this as unknown as Worker, new MessageEvent("message", { data }));
  }
}

const LOADED = { threads: 1, hashMb: 64, maxThreads: 8, fallback: null } as const;

function callbacks(): EngineSearchCallbacks & {
  readonly onStarted: Mock<EngineSearchCallbacks["onStarted"]>;
  readonly onProgress: Mock<EngineSearchCallbacks["onProgress"]>;
  readonly onResult: Mock<EngineSearchCallbacks["onResult"]>;
  readonly onFailure: Mock<EngineSearchCallbacks["onFailure"]>;
} {
  return {
    onStarted: vi.fn<EngineSearchCallbacks["onStarted"]>(),
    onProgress: vi.fn<EngineSearchCallbacks["onProgress"]>(),
    onResult: vi.fn<EngineSearchCallbacks["onResult"]>(),
    onFailure: vi.fn<EngineSearchCallbacks["onFailure"]>(),
  };
}

describe("BrowserEngineClient", () => {
  it("routes request-scoped progress and reuses a completed Worker", () => {
    const worker = new FakeWorker();
    const createWorker = vi.fn(() => worker as unknown as Worker);
    const client = new BrowserEngineClient(createWorker);
    const first = callbacks();

    client.analyze({ moves: [], searchTimeMs: 1_000, multiPv: 1 }, first);
    expect(worker.posted[0]).toEqual({
      type: "analyze",
      requestId: 1,
      request: { moves: [], searchTimeMs: 1_000, multiPv: 1, stopId: 0 },
      engine: { threads: 1, hashMb: 64 },
    });

    worker.emit({ type: "started", requestId: 1 });
    worker.emit({
      type: "progress",
      requestId: 1,
      update: engineSuccess("d4", 1),
      elapsedMs: 250,
    });
    worker.emit({
      type: "result",
      requestId: 1,
      response: engineSuccess("d4", 3),
      elapsedMs: 1_000,
    });

    expect(first.onStarted).toHaveBeenCalledOnce();
    expect(first.onProgress).toHaveBeenCalledWith(engineSuccess("d4", 1), 250);
    expect(first.onResult).toHaveBeenCalledWith(engineSuccess("d4", 3), 1_000);

    client.analyze({ moves: ["d4"], searchTimeMs: 5_000, multiPv: 3 }, callbacks());
    expect(createWorker).toHaveBeenCalledOnce();
    expect(worker.posted[1]).toMatchObject({ type: "analyze", requestId: 2 });
  });

  it("ends the Worker to cancel before its engine posts a stop signal, and ignores the dead request", () => {
    const firstWorker = new FakeWorker();
    const secondWorker = new FakeWorker();
    const workers = [firstWorker, secondWorker];
    const client = new BrowserEngineClient(() => workers.shift() as unknown as Worker);
    const first = callbacks();
    const handle = client.analyze({ moves: [], searchTimeMs: 20_000 }, first);

    handle.cancel();
    expect(firstWorker.terminate).toHaveBeenCalledOnce();
    firstWorker.emit({ type: "result", requestId: 1, response: engineSuccess(), elapsedMs: 1_000 });
    expect(first.onResult).not.toHaveBeenCalled();

    client.analyze({ moves: [], searchTimeMs: 1_000 }, callbacks());
    expect(secondWorker.posted[0]).toMatchObject({ type: "analyze", requestId: 2 });
  });

  it("stops a 7×7 search through the engine's stop signal, keeping the engine for the next", () => {
    const worker = new FakeWorker();
    const client = new BrowserEngineClient(() => worker as unknown as Worker);
    const stopSignal = new Int32Array(1);
    const first = callbacks();
    const handle = client.analyze({ moves: [], searchTimeMs: 20_000 }, first);
    worker.emit({ type: "loaded", requestId: 1, engine: LOADED, stopSignal });
    worker.emit({ type: "started", requestId: 1 });

    // The first search ran while the new engine's signal held 0; a stop changes it.
    expect(worker.posted[0]?.request.stopId).toBe(0);
    handle.cancel();
    expect(worker.terminate).not.toHaveBeenCalled();
    expect(Atomics.load(stopSignal, 0)).toBe(1);
    worker.emit({ type: "result", requestId: 1, response: engineSuccess(), elapsedMs: 1_000 });
    expect(first.onResult).not.toHaveBeenCalled();

    // The next search gets a value of its own, stored before it is sent.
    const second = callbacks();
    client.analyze({ moves: ["d4"], searchTimeMs: 20_000 }, second);
    expect(Atomics.load(stopSignal, 0)).toBe(2);
    expect(worker.posted[1]?.request).toEqual({ moves: ["d4"], searchTimeMs: 20_000, stopId: 2 });

    // A newer search stops it and waits for it to return before going.
    const third = callbacks();
    client.analyze({ moves: ["d4", "c3"], searchTimeMs: 20_000 }, third);
    expect(Atomics.load(stopSignal, 0)).toBe(3);
    expect(worker.posted).toHaveLength(2);
    worker.emit({ type: "result", requestId: 2, response: engineSuccess(), elapsedMs: 1_000 });
    expect(second.onResult).not.toHaveBeenCalled();
    expect(Atomics.load(stopSignal, 0)).toBe(4);
    expect(worker.posted[2]?.request).toMatchObject({ moves: ["d4", "c3"], stopId: 4 });
    worker.emit({ type: "result", requestId: 3, response: engineSuccess("c3"), elapsedMs: 1_000 });
    expect(third.onResult).toHaveBeenCalledOnce();
    expect(worker.terminate).not.toHaveBeenCalled();
  });

  it("starts a new engine's signal at 0 again once the Worker has been ended", () => {
    const workers: FakeWorker[] = [];
    const client = new BrowserEngineClient(() => {
      const worker = new FakeWorker();
      workers.push(worker);
      return worker as unknown as Worker;
    });
    client.analyze({ moves: [], searchTimeMs: 1_000 }, callbacks());
    workers[0]?.emit({
      type: "loaded",
      requestId: 1,
      engine: LOADED,
      stopSignal: new Int32Array(1),
    });
    workers[0]?.emit({ type: "result", requestId: 1, response: engineSuccess(), elapsedMs: 1_000 });
    client.analyze({ moves: ["d4"], searchTimeMs: 1_000 }, callbacks());
    expect(workers[0]?.posted[1]?.request.stopId).toBe(1);

    client.restart();
    expect(workers[0]?.terminate).toHaveBeenCalledOnce();
    expect(workers[1]?.posted[0]?.request.stopId).toBe(0);
  });

  it("sends a solved board no stop, since it finishes at once", () => {
    const worker = new FakeWorker();
    const client = new BrowserEngineClient(() => worker as unknown as Worker);

    client.analyze({ moves: [], searchTimeMs: 1_000, boardSize: 5 }, callbacks());
    expect(worker.posted[0]?.request).toEqual({ moves: [], searchTimeMs: 1_000, boardSize: 5 });
  });

  it("gives each board size its own engine, started when that board is first analyzed", () => {
    const workers: FakeWorker[] = [];
    const client = new BrowserEngineClient(() => {
      const worker = new FakeWorker();
      workers.push(worker);
      return worker as unknown as Worker;
    });

    client.analyze({ moves: [], searchTimeMs: 1_000 }, callbacks());
    expect(workers).toHaveLength(1);
    client.analyze({ moves: ["c3"], searchTimeMs: 1_000, boardSize: 5 }, callbacks());
    client.analyze({ moves: ["b2"], searchTimeMs: 1_000, boardSize: 3 }, callbacks());

    expect(workers).toHaveLength(3);
    expect(workers[1]?.posted[0]?.request).toMatchObject({ boardSize: 5 });
    expect(workers[2]?.posted[0]?.request).toMatchObject({ boardSize: 3 });
    // A solved board's search is left to finish, so leaving it ends no Worker.
    expect(workers[1]?.terminate).not.toHaveBeenCalled();
  });

  it("lets a 5×5 search it no longer needs finish, then runs only the newest", () => {
    const worker = new FakeWorker();
    const createWorker = vi.fn(() => worker as unknown as Worker);
    const client = new BrowserEngineClient(createWorker);
    const five = (move: "a1" | "b1" | "c1") =>
      ({ moves: [move], searchTimeMs: 1_000, boardSize: 5 }) as const;
    const first = callbacks();
    const skipped = callbacks();
    const newest = callbacks();

    client.analyze(five("a1"), first);
    client.analyze(five("b1"), skipped);
    client.analyze(five("c1"), newest);

    // The table took seconds to unpack: the busy engine is kept, not ended.
    expect(worker.terminate).not.toHaveBeenCalled();
    expect(worker.posted).toHaveLength(1);

    worker.emit({
      type: "result",
      requestId: 1,
      response: engineSuccess("a1", 0, { exact: true }),
      elapsedMs: 1_000,
    });
    expect(first.onResult).not.toHaveBeenCalled();
    expect(worker.posted.map((command) => command.request.moves)).toEqual([["a1"], ["c1"]]);

    worker.emit({ type: "started", requestId: 3 });
    worker.emit({
      type: "result",
      requestId: 3,
      response: engineSuccess("d4", 0, { exact: true }),
      elapsedMs: 1_000,
    });
    expect(newest.onStarted).toHaveBeenCalledOnce();
    expect(newest.onResult).toHaveBeenCalledOnce();
    expect(skipped.onStarted).not.toHaveBeenCalled();
    expect(createWorker).toHaveBeenCalledOnce();
  });

  it("restarts by ending every engine and running the live search on a new one", () => {
    const workers: FakeWorker[] = [];
    const client = new BrowserEngineClient(() => {
      const worker = new FakeWorker();
      workers.push(worker);
      return worker as unknown as Worker;
    });
    const live = callbacks();

    client.analyze({ moves: [], searchTimeMs: 1_000 }, callbacks());
    workers[0]?.emit({ type: "result", requestId: 1, response: engineSuccess(), elapsedMs: 1_000 });
    client.analyze({ moves: ["a1"], searchTimeMs: 1_000, boardSize: 5 }, callbacks());
    client.analyze({ moves: ["b1"], searchTimeMs: 1_000, boardSize: 5 }, live);
    client.restart();

    expect(workers.slice(0, 2).map((worker) => worker.terminate.mock.calls.length)).toEqual([1, 1]);
    expect(workers).toHaveLength(3);
    expect(workers[2]?.posted).toEqual([
      {
        type: "analyze",
        requestId: 3,
        request: { moves: ["b1"], searchTimeMs: 1_000, boardSize: 5 },
        engine: { threads: 1, hashMb: 64 },
      },
    ]);

    workers[2]?.emit({
      type: "result",
      requestId: 3,
      response: engineSuccess("c3"),
      elapsedMs: 1_000,
    });
    expect(live.onResult).toHaveBeenCalledOnce();
  });

  it("ends the 7×7 engine for new options, running its live search on a new one", () => {
    const workers: FakeWorker[] = [];
    const client = new BrowserEngineClient(() => {
      const worker = new FakeWorker();
      workers.push(worker);
      return worker as unknown as Worker;
    });
    const live = callbacks();

    client.analyze({ moves: ["a1"], searchTimeMs: 1_000, boardSize: 5 }, callbacks());
    client.analyze({ moves: [], searchTimeMs: 20_000 }, live);
    client.configure({ threads: 1, hashMb: 64 });
    expect(workers).toHaveLength(2);

    client.configure({ threads: 4, hashMb: 256 });

    // The 5×5 engine has neither option, so its search carries on.
    expect(workers[0]?.terminate).not.toHaveBeenCalled();
    expect(workers[1]?.terminate).toHaveBeenCalledOnce();
    expect(workers[2]?.posted).toEqual([
      {
        type: "analyze",
        requestId: 2,
        request: { moves: [], searchTimeMs: 20_000, stopId: 0 },
        engine: { threads: 4, hashMb: 256 },
      },
    ]);
    workers[2]?.emit({
      type: "result",
      requestId: 2,
      response: engineSuccess("c3"),
      elapsedMs: 1_000,
    });
    expect(live.onResult).toHaveBeenCalledOnce();
  });

  it("ends the 7×7 engine for another search, and sends every option with each search", () => {
    const workers: FakeWorker[] = [];
    const client = new BrowserEngineClient(() => {
      const worker = new FakeWorker();
      workers.push(worker);
      return worker as unknown as Worker;
    });
    const bot = { threads: 1, hashMb: 64, search: "mcts" } as const;

    client.configure(bot);
    client.analyze({ moves: [], searchTimeMs: 1_000, maxNodes: 100 }, callbacks());
    client.configure({ ...bot });
    expect(workers[0]?.terminate).not.toHaveBeenCalled();
    expect(workers[0]?.posted[0]?.engine).toEqual(bot);

    client.configure({ ...bot, search: "minimax" });
    expect(workers[0]?.terminate).toHaveBeenCalledOnce();
    expect(workers[1]?.posted[0]?.engine).toEqual({ ...bot, search: "minimax" });
  });

  it("ends the 7×7 engine for another net, but not for naming the one it plays", () => {
    const workers: FakeWorker[] = [];
    const client = new BrowserEngineClient(() => {
      const worker = new FakeWorker();
      workers.push(worker);
      return worker as unknown as Worker;
    });
    const options = { threads: 1, hashMb: 64 } as const;

    client.configure(options);
    client.analyze({ moves: [], searchTimeMs: 1_000 }, callbacks());
    client.configure({ ...options, net: DEFAULT_NET });
    // MCTS reads no net, so naming one changes nothing there either.
    client.configure({ ...options, search: "mcts" });
    client.configure({ ...options, search: "mcts", net: OTHER_NET });
    expect(workers).toHaveLength(2);

    client.configure({ ...options, search: "minimax", net: OTHER_NET });
    expect(workers[1]?.terminate).toHaveBeenCalledOnce();
    expect(workers[2]?.posted[0]?.engine).toEqual({
      ...options,
      search: "minimax",
      net: OTHER_NET,
    });
  });

  it("publishes what the 7×7 engine got until the options change", () => {
    const workers: FakeWorker[] = [];
    const client = new BrowserEngineClient(() => {
      const worker = new FakeWorker();
      workers.push(worker);
      return worker as unknown as Worker;
    });
    const listener = vi.fn();
    const unsubscribe = client.subscribe(listener);
    const got = { threads: 1, hashMb: 64, maxThreads: 8, fallback: "threads_failed" } as const;

    client.configure({ threads: 4, hashMb: 64 });
    listener.mockClear();
    expect(client.loadedEngine()).toBeNull();
    client.analyze({ moves: [], searchTimeMs: 1_000 }, callbacks());
    workers[0]?.emit({ type: "loaded", requestId: 1, engine: got, stopSignal: null });
    expect(client.loadedEngine()).toEqual(got);
    expect(listener).toHaveBeenCalledOnce();

    // A 5×5 engine says nothing about the 7×7 one.
    client.analyze({ moves: ["a1"], searchTimeMs: 1_000, boardSize: 5 }, callbacks());
    workers[1]?.emit({
      type: "loaded",
      requestId: 2,
      engine: { threads: 1, hashMb: 0, maxThreads: 8, fallback: null },
      stopSignal: null,
    });
    expect(client.loadedEngine()).toEqual(got);

    // Ending the engine keeps what it got: the same options get the same again.
    client.restart();
    expect(client.loadedEngine()).toEqual(got);

    client.configure({ threads: 2, hashMb: 64 });
    expect(client.loadedEngine()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    client.analyze({ moves: [], searchTimeMs: 1_000 }, callbacks());
    workers.at(-1)?.emit({
      type: "loaded",
      requestId: 4,
      engine: { ...got, threads: 2 },
      stopSignal: null,
    });
    expect(client.loadedEngine()).toMatchObject({ threads: 2 });
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
