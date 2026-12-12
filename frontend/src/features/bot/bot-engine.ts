/**
 * The bot's moves come from its own engine, apart from the analysis engine, so
 * the analysis settings never change how it plays. It searches on one thread
 * with the default table, and forgets each search before the next: a position
 * then always gets the same reply under a node limit, on any device, however
 * the game reached it.
 */

import type { AnalysisRequest, AnalysisResponse } from "@poe2/engine-wasm";
import { parseSquare, type Square } from "@poe2/rules";

import {
  encodeEngineMoves,
  engineAnalysisError,
  engineVariantFields,
} from "../analysis/engine-analysis-adapter.ts";
import { BrowserEngineClient, type EngineSearchHandle } from "../analysis/browser-engine-client.ts";
import type { EngineOptions } from "../analysis/engine-worker-protocol.ts";
import type { BotGame } from "./bot-game.ts";
import { NODE_LIMIT_TIME_CAP_MS, playsPerfectly, type BotSearch } from "./bot-opponent.ts";

/** What a search may take when the board is solved: the engine ignores it there. */
const SOLVED_SEARCH_TIME_MS = 1;

export type BotEngineClient = Pick<BrowserEngineClient, "analyze" | "configure" | "dispose">;

export function botEngineOptions(search: BotSearch): EngineOptions {
  return { threads: 1, hashMb: 64, search, fresh: true };
}

/** The search for the bot's next move in `game`. */
export function botMoveRequest(game: BotGame): AnalysisRequest {
  const moves = encodeEngineMoves(game.moves);
  const variant = engineVariantFields(game.variant);
  if (playsPerfectly(game.variant.boardSize)) {
    return { moves, searchTimeMs: SOLVED_SEARCH_TIME_MS, ...variant };
  }
  const { limit } = game.opponent;
  return limit.kind === "nodes"
    ? { moves, searchTimeMs: NODE_LIMIT_TIME_CAP_MS, maxNodes: limit.nodes, ...variant }
    : { moves, searchTimeMs: limit.timeMs, ...variant };
}

/**
 * A search that ended before minimax finished its first depth, on a device
 * slower than the time limit allows, is asked again for that depth alone.
 */
function firstDepthRequest(request: AnalysisRequest): AnalysisRequest {
  const { maxNodes: _ignored, ...rest } = request;
  return { ...rest, searchTimeMs: NODE_LIMIT_TIME_CAP_MS, maxDepth: 1 };
}

export interface BotMoveCallbacks {
  readonly onMove: (square: Square) => void;
  readonly onFailure: (message: string) => void;
}

/** Asks the engine for the bot's move in `game`, which must be the bot's turn. */
export function requestBotMove(
  engine: BotEngineClient,
  game: BotGame,
  callbacks: BotMoveCallbacks,
): EngineSearchHandle {
  engine.configure(botEngineOptions(game.opponent.search));
  let current: EngineSearchHandle | null = null;
  let cancelled = false;

  const search = (request: AnalysisRequest, retried: boolean): void => {
    current = engine.analyze(request, {
      onStarted() {},
      onProgress() {},
      onResult(response: AnalysisResponse) {
        if (cancelled) {
          return;
        }
        if (response.ok) {
          const square = parseSquare(response.bestMove, game.variant.boardSize);
          if (square === null) {
            callbacks.onFailure(`The bot chose a square off the board: ${response.bestMove}.`);
            return;
          }
          callbacks.onMove(square);
          return;
        }
        if (response.error.code === "search_incomplete" && !retried) {
          search(firstDepthRequest(request), true);
          return;
        }
        callbacks.onFailure(engineAnalysisError(response.error));
      },
      onFailure(message) {
        if (!cancelled) {
          callbacks.onFailure(message);
        }
      },
    });
  };

  search(botMoveRequest(game), false);
  return {
    cancel() {
      cancelled = true;
      current?.cancel();
    },
  };
}

export const botEngineClient = new BrowserEngineClient();

if (import.meta.hot !== undefined) {
  import.meta.hot.dispose(() => {
    botEngineClient.dispose();
  });
}
