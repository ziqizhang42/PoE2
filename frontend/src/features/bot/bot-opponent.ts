/** How strong the bot is: which search it plays with, and what stops each search. */

import type { Search } from "@poe2/engine-wasm";

export type BotSearch = Search;

export const BOT_SEARCHES: readonly BotSearch[] = ["minimax", "mcts"];

/**
 * What ends the bot's search for each move. A node limit plays the same on
 * every device; a time limit plays stronger on a faster one.
 */
export type BotLimit =
  | { readonly kind: "nodes"; readonly nodes: number }
  | { readonly kind: "time"; readonly timeMs: number };

export interface BotOpponent {
  readonly search: BotSearch;
  readonly limit: BotLimit;
}

/**
 * Node limits offered for each search. Minimax counts positions, about four
 * million a second on a desktop; MCTS counts simulations, about half a million
 * a second. Minimax needs about 50 positions to finish its first depth.
 */
export const NODE_STOPS: Readonly<Record<BotSearch, readonly number[]>> = {
  minimax: [
    100, 300, 1_000, 3_000, 10_000, 30_000, 100_000, 300_000, 1_000_000, 3_000_000, 10_000_000,
  ],
  mcts: [100, 300, 1_000, 3_000, 10_000, 30_000, 100_000, 300_000, 1_000_000],
};

export const TIME_STOPS: readonly number[] = [100, 200, 500, 1_000, 2_000, 5_000, 10_000, 30_000];

/**
 * The longest a node-limited search may run. A device too slow to reach the
 * limit by then plays the move it has, a little weaker.
 */
export const NODE_LIMIT_TIME_CAP_MS = 60_000;

export const DEFAULT_BOT_OPPONENT: BotOpponent = {
  search: "minimax",
  limit: { kind: "nodes", nodes: 10_000 },
};

const WHOLE_NUMBER = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });

export function isBotSearch(value: unknown): value is BotSearch {
  return BOT_SEARCHES.some((search) => search === value);
}

/** Whether `opponent` is one this page offers, as a saved game or setup must be. */
export function isBotOpponent(value: unknown): value is BotOpponent {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const { search, limit } = value as { search?: unknown; limit?: unknown };
  if (!isBotSearch(search) || typeof limit !== "object" || limit === null) {
    return false;
  }
  const { kind, nodes, timeMs } = limit as { kind?: unknown; nodes?: unknown; timeMs?: unknown };
  if (kind === "nodes") {
    return NODE_STOPS[search].some((stop) => stop === nodes);
  }
  return kind === "time" && TIME_STOPS.some((stop) => stop === timeMs);
}

/** The stops a limit of this kind moves between, for this search. */
export function limitStops(search: BotSearch, kind: BotLimit["kind"]): readonly number[] {
  return kind === "nodes" ? NODE_STOPS[search] : TIME_STOPS;
}

export function limitValue(limit: BotLimit): number {
  return limit.kind === "nodes" ? limit.nodes : limit.timeMs;
}

export function limitOf(kind: BotLimit["kind"], value: number): BotLimit {
  return kind === "nodes" ? { kind, nodes: value } : { kind, timeMs: value };
}

/** The stop nearest `value` on a log scale, so a switch keeps about the same strength. */
export function nearestStop(stops: readonly number[], value: number): number {
  let best = stops[0] ?? value;
  for (const stop of stops) {
    if (Math.abs(Math.log(stop / value)) < Math.abs(Math.log(best / value))) {
      best = stop;
    }
  }
  return best;
}

/** The opponent with another search, its node limit moved to the nearest stop that search has. */
export function withSearch(opponent: BotOpponent, search: BotSearch): BotOpponent {
  const { limit } = opponent;
  return {
    search,
    limit:
      limit.kind === "nodes"
        ? { kind: "nodes", nodes: nearestStop(NODE_STOPS[search], limit.nodes) }
        : limit,
  };
}

/** The opponent with the other kind of limit, at its default stop. */
export function withLimitKind(opponent: BotOpponent, kind: BotLimit["kind"]): BotOpponent {
  if (opponent.limit.kind === kind) {
    return opponent;
  }
  return {
    search: opponent.search,
    limit: kind === "nodes" ? { kind, nodes: 10_000 } : { kind, timeMs: 1_000 },
  };
}

export function searchName(search: BotSearch): string {
  return search === "minimax" ? "Minimax" : "MCTS";
}

export function describeSearch(search: BotSearch): string {
  return search === "minimax"
    ? "Searches ahead and judges positions with the engine's trained net. The stronger of the two."
    : "Plays out random games from each move and picks the one that wins most often. Much weaker, and plays to win rather than to win by more.";
}

/** "10,000 positions", "1 simulation", "0.5 seconds". */
export function formatLimit(search: BotSearch, limit: BotLimit): string {
  if (limit.kind === "time") {
    const seconds = limit.timeMs / 1_000;
    return `${String(seconds)} ${seconds === 1 ? "second" : "seconds"}`;
  }
  const unit = search === "minimax" ? "position" : "simulation";
  return `${WHOLE_NUMBER.format(limit.nodes)} ${unit}${limit.nodes === 1 ? "" : "s"}`;
}

/** Whether the board is one the engine has solved, where the bot always plays perfectly. */
export function playsPerfectly(boardSize: number): boolean {
  return boardSize === 3 || boardSize === 5;
}

/** "Minimax, 10,000 positions a move", or "Perfect play" on a solved board. */
export function describeOpponent(opponent: BotOpponent, boardSize: number): string {
  if (playsPerfectly(boardSize)) {
    return "Perfect play";
  }
  return `${searchName(opponent.search)}, ${formatLimit(opponent.search, opponent.limit)} a move`;
}
