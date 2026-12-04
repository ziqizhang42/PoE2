import { describe, expect, it, vi, type Mock } from "vitest";

import { engineSuccess } from "../../test/engine.ts";
import { BrowserEngineClient, type EngineSearchCallbacks } from "./browser-engine-client.ts";
import type { EngineWorkerCommand, EngineWorkerEvent } from "./engine-worker-protocol.ts";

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
      request: { moves: [], searchTimeMs: 1_000, multiPv: 1 },
    });

    worker.emit({ type: "started", requestId: 1 });
    worker.emit({
      type: "progress",
      requestId: 1,
      update: engineSuccess("d4", 1),
      elapsedMs: 250,
    });
    worker.emit({ type: "result", requestId: 1, response: engineSuccess("d4", 3) });

    expect(first.onStarted).toHaveBeenCalledOnce();
    expect(first.onProgress).toHaveBeenCalledWith(engineSuccess("d4", 1), 250);
    expect(first.onResult).toHaveBeenCalledWith(engineSuccess("d4", 3));

    client.analyze({ moves: ["d4"], searchTimeMs: 5_000, multiPv: 3 }, callbacks());
    expect(createWorker).toHaveBeenCalledOnce();
    expect(worker.posted[1]).toMatchObject({ type: "analyze", requestId: 2 });
  });

  it("terminates for cancellation and ignores messages from the dead request", () => {
    const firstWorker = new FakeWorker();
    const secondWorker = new FakeWorker();
    const workers = [firstWorker, secondWorker];
    const client = new BrowserEngineClient(() => workers.shift() as unknown as Worker);
    const first = callbacks();
    const handle = client.analyze({ moves: [], searchTimeMs: 20_000 }, first);

    handle.cancel();
    expect(firstWorker.terminate).toHaveBeenCalledOnce();
    firstWorker.emit({ type: "result", requestId: 1, response: engineSuccess() });
    expect(first.onResult).not.toHaveBeenCalled();

    client.analyze({ moves: [], searchTimeMs: 1_000 }, callbacks());
    expect(secondWorker.posted[0]).toMatchObject({ type: "analyze", requestId: 2 });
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

    expect(workers).toHaveLength(2);
    expect(workers[1]?.posted[0]?.request).toMatchObject({ boardSize: 5 });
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
    });
    expect(first.onResult).not.toHaveBeenCalled();
    expect(worker.posted.map((command) => command.request.moves)).toEqual([["a1"], ["c1"]]);

    worker.emit({ type: "started", requestId: 3 });
    worker.emit({
      type: "result",
      requestId: 3,
      response: engineSuccess("d4", 0, { exact: true }),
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
    workers[0]?.emit({ type: "result", requestId: 1, response: engineSuccess() });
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
      },
    ]);

    workers[2]?.emit({ type: "result", requestId: 3, response: engineSuccess("c3") });
    expect(live.onResult).toHaveBeenCalledOnce();
  });
});
