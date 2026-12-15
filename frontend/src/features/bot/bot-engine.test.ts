import { describe, expect, it, vi } from "vitest";

import type { AnalysisRequest, AnalysisResponse } from "@poe2/engine-wasm";
import { UNTIMED } from "@poe2/protocol";
import { parseSquare, STANDARD_VARIANT, type Variant } from "@poe2/rules";

import type { EngineSearchCallbacks } from "../analysis/browser-engine-client.ts";
import { DEFAULT_MCTS_NET, DEFAULT_NET } from "../analysis/engine-nets.ts";
import { engineSuccess, TEST_ENGINE_API_VERSION, TEST_ENGINE_VERSION } from "../../test/engine.ts";
import { playBotGameMove, startBotGame, type BotGame } from "./bot-game.ts";
import { botMoveRequest, requestBotMove, type BotEngineClient } from "./bot-engine.ts";
import type { BotOpponent } from "./bot-opponent.ts";

const MINIMAX_10K: BotOpponent = { search: "minimax", limit: { kind: "nodes", nodes: 10_000 } };

function botToMove(variant: Variant = STANDARD_VARIANT, opponent = MINIMAX_10K): BotGame {
  const game = startBotGame({
    id: "game",
    now: 0,
    variant,
    humanSeat: 1,
    opponent,
    timeControl: UNTIMED,
  });
  const square = parseSquare("b2", variant.boardSize);
  const played = square === null ? null : playBotGameMove(game, square, 1_000);
  if (played === null) {
    throw new Error("b2 was refused");
  }
  return played;
}

function fakeEngine() {
  const searches: { request: AnalysisRequest; callbacks: EngineSearchCallbacks }[] = [];
  const cancel = vi.fn();
  const engine = {
    configure: vi.fn<BotEngineClient["configure"]>(),
    dispose: vi.fn<BotEngineClient["dispose"]>(),
    analyze: vi.fn<BotEngineClient["analyze"]>((request, callbacks) => {
      searches.push({ request, callbacks });
      return { cancel };
    }),
  };
  return { engine, searches, cancel };
}

function failure(code: "search_incomplete" | "invalid_request"): AnalysisResponse {
  return {
    ok: false,
    error: { code, message: `refused: ${code}` },
    engineVersion: TEST_ENGINE_VERSION,
    apiVersion: TEST_ENGINE_API_VERSION,
  };
}

describe("the bot's move requests", () => {
  it("searches the standard board to its node limit, with no time to cut it short", () => {
    expect(botMoveRequest(botToMove())).toEqual({
      moves: ["b2"],
      maxNodes: 10_000,
      handicapHalfPoints: 14,
    });
  });

  it("searches to a time limit when that is the limit", () => {
    const timed = botToMove(STANDARD_VARIANT, {
      search: "mcts",
      limit: { kind: "time", timeMs: 500 },
    });

    expect(botMoveRequest(timed)).toEqual({
      moves: ["b2"],
      searchTimeMs: 500,
      handicapHalfPoints: 14,
    });
  });

  it("names the board and handicap of any other game", () => {
    expect(botMoveRequest(botToMove({ boardSize: 7, handicapHalfPoints: 20 }))).toMatchObject({
      handicapHalfPoints: 20,
    });
    expect(botMoveRequest(botToMove({ boardSize: 5, handicapHalfPoints: 16 }))).toEqual({
      moves: ["b2"],
      searchTimeMs: 1,
      boardSize: 5,
      handicapHalfPoints: 16,
    });
  });
});

describe("asking the engine for the bot's move", () => {
  it("uses its own one-thread engine of the chosen search, keeping what it searched", () => {
    const { engine } = fakeEngine();

    requestBotMove(engine, botToMove(STANDARD_VARIANT, { ...MINIMAX_10K, search: "mcts" }), {
      onMove: vi.fn(),
      onFailure: vi.fn(),
    });

    // A game saved before MCTS had nets plays its strongest.
    expect(engine.configure).toHaveBeenCalledWith({
      threads: 1,
      hashMb: 64,
      search: "mcts",
      net: DEFAULT_MCTS_NET,
    });
  });

  it("gives minimax its net, and a game saved before nets could be chosen the strongest", () => {
    const { engine } = fakeEngine();
    const callbacks = { onMove: vi.fn(), onFailure: vi.fn() };

    requestBotMove(
      engine,
      botToMove(STANDARD_VARIANT, { ...MINIMAX_10K, net: DEFAULT_NET }),
      callbacks,
    );
    requestBotMove(engine, botToMove(), callbacks);

    for (const [options] of engine.configure.mock.calls) {
      expect(options).toEqual({ threads: 1, hashMb: 64, search: "minimax", net: DEFAULT_NET });
    }
  });

  it("answers with the engine's best move", () => {
    const { engine, searches } = fakeEngine();
    const onMove = vi.fn();

    requestBotMove(engine, botToMove(), { onMove, onFailure: vi.fn() });
    searches[0]?.callbacks.onResult(engineSuccess("e4"), 1_000);

    expect(onMove).toHaveBeenCalledWith(parseSquare("e4", 7));
  });

  it("asks for the first depth alone when the search ended before finishing it", () => {
    const { engine, searches } = fakeEngine();
    const onMove = vi.fn();

    requestBotMove(engine, botToMove(), { onMove, onFailure: vi.fn() });
    searches[0]?.callbacks.onResult(failure("search_incomplete"), 1_000);

    expect(searches[1]?.request).toEqual({
      moves: ["b2"],
      maxNodes: Number.MAX_SAFE_INTEGER,
      maxDepth: 1,
      handicapHalfPoints: 14,
    });
    searches[1]?.callbacks.onResult(engineSuccess("d4"), 1_000);
    expect(onMove).toHaveBeenCalledOnce();
  });

  it("reports what the engine refused, and a Worker that failed", () => {
    const { engine, searches } = fakeEngine();
    const onFailure = vi.fn();

    requestBotMove(engine, botToMove(), { onMove: vi.fn(), onFailure });
    searches[0]?.callbacks.onResult(failure("invalid_request"), 1_000);
    requestBotMove(engine, botToMove(), { onMove: vi.fn(), onFailure });
    searches[1]?.callbacks.onFailure("The analysis Worker crashed.");

    expect(onFailure.mock.calls).toEqual([
      ["refused: invalid_request"],
      ["The analysis Worker crashed."],
    ]);
  });

  it("says nothing more once cancelled", () => {
    const { engine, searches, cancel } = fakeEngine();
    const onMove = vi.fn();

    requestBotMove(engine, botToMove(), { onMove, onFailure: vi.fn() }).cancel();
    searches[0]?.callbacks.onResult(engineSuccess("e4"), 1_000);

    expect(cancel).toHaveBeenCalled();
    expect(onMove).not.toHaveBeenCalled();
  });
});
