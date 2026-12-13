/** How the bot plays: which search, with minimax which net, and what stops each search. */

import type { Search } from "@poe2/engine-wasm";

import { DEFAULT_NET, ENGINE_NETS, engineNet, type EngineNet } from "../analysis/engine-nets.ts";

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
  /**
   * The net minimax judges positions with. MCTS reads none, so it has none,
   * and nor does a game saved before a net could be chosen, which plays the
   * strongest. A net no longer offered plays the strongest too.
   */
  readonly net?: string;
  readonly limit: BotLimit;
}

/**
 * Node limits offered for each search. Minimax counts positions, about four
 * million a second on a desktop; MCTS counts playouts, about half a million
 * a second. Minimax needs about 50 positions to finish its first depth.
 */
export const NODE_STOPS: Readonly<Record<BotSearch, readonly number[]>> = {
  minimax: [
    100, 300, 1_000, 3_000, 10_000, 30_000, 100_000, 300_000, 1_000_000, 3_000_000, 10_000_000,
  ],
  mcts: [100, 300, 1_000, 3_000, 10_000, 30_000, 100_000, 300_000, 1_000_000],
};

export const TIME_STOPS: readonly number[] = [100, 200, 500, 1_000, 2_000, 5_000, 10_000, 30_000];

export const DEFAULT_BOT_OPPONENT: BotOpponent = {
  search: "minimax",
  net: DEFAULT_NET,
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
  const { search, net, limit } = value as { search?: unknown; net?: unknown; limit?: unknown };
  if (!isBotSearch(search) || typeof limit !== "object" || limit === null) {
    return false;
  }
  if (net !== undefined && (search !== "minimax" || typeof net !== "string")) {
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

/** The net the opponent plays with: null for MCTS, which reads none. */
export function opponentNet(opponent: BotOpponent): string | null {
  return opponent.search === "minimax" ? engineNet(opponent.net).name : null;
}

/**
 * The opponent with another search, its node limit moved to the nearest stop
 * that search has. Minimax starts on the strongest net.
 */
export function withSearch(opponent: BotOpponent, search: BotSearch): BotOpponent {
  if (opponent.search === search) {
    return opponent;
  }
  const { limit } = opponent;
  return {
    search,
    ...(search === "minimax" ? { net: DEFAULT_NET } : {}),
    limit:
      limit.kind === "nodes"
        ? { kind: "nodes", nodes: nearestStop(NODE_STOPS[search], limit.nodes) }
        : limit,
  };
}

/** The opponent with another limit, keeping its search and net. */
export function withLimit(opponent: BotOpponent, limit: BotLimit): BotOpponent {
  return { ...opponent, limit };
}

/** The opponent with the other kind of limit, at its default stop. */
export function withLimitKind(opponent: BotOpponent, kind: BotLimit["kind"]): BotOpponent {
  if (opponent.limit.kind === kind) {
    return opponent;
  }
  return withLimit(opponent, kind === "nodes" ? { kind, nodes: 10_000 } : { kind, timeMs: 1_000 });
}

export function searchName(search: BotSearch): string {
  return search === "minimax" ? "Minimax" : "MCTS";
}

/** What each search does to choose a move. How strong a net is, the net choice says. */
export function describeSearch(search: BotSearch): string {
  return search === "minimax"
    ? "Looks ahead through every reply to each move, judges where each line ends with a net, and plays the move that wins the most points."
    : "Plays random games on from each move and plays the one that wins most often: it plays to win, not for the margin.";
}

/** "10,000 positions", "1 playout", "0.5 seconds". */
export function formatLimit(search: BotSearch, limit: BotLimit): string {
  if (limit.kind === "time") {
    const seconds = limit.timeMs / 1_000;
    return `${String(seconds)} ${seconds === 1 ? "second" : "seconds"}`;
  }
  const unit = search === "minimax" ? "position" : "playout";
  return `${WHOLE_NUMBER.format(limit.nodes)} ${unit}${limit.nodes === 1 ? "" : "s"}`;
}

/** How hard the bot is to beat, a step on the scale `MENACES` names. */
export type Menace = 0 | 1 | 2 | 3 | 4;

interface MenaceName {
  readonly name: string;
  readonly line: string;
}

export const MENACES: readonly [MenaceName, MenaceName, MenaceName, MenaceName, MenaceName] = [
  { name: "Gentle", line: "Leaves you plenty of chances." },
  { name: "Steady", line: "Punishes careless moves." },
  { name: "Sharp", line: "Few mistakes go unpunished." },
  { name: "Ruthless", line: "Winning takes your very best." },
  { name: "Merciless", line: "You will very likely lose." },
];

/** Where each search's scale starts: so few nodes that it barely looks ahead. */
const MENACE_FLOOR = 100;

/**
 * Where each search's scale ends, and how far up it climbs by then. MCTS,
 * weaker than minimax at any limit, tops out a step lower.
 */
const MENACE_TOP: Readonly<Record<BotSearch, { readonly nodes: number; readonly reach: number }>> =
  {
    minimax: { nodes: 10_000_000, reach: 1 },
    mcts: { nodes: 1_000_000, reach: 0.75 },
  };

/**
 * Positions or playouts a second counted for a time limit: a quarter of a
 * desktop's, so a slower device still earns the name.
 */
const COUNTED_PER_SECOND: Readonly<Record<BotSearch, number>> = {
  minimax: 1_000_000,
  mcts: 125_000,
};

/** How much less each net down the list, weaker than the one before it, makes the bot. */
const NET_STEP = 0.1;

/**
 * How hard the bot is to beat: further up the more it searches, on a log
 * scale, a time limit counted as the nodes it would reach. A weaker net
 * takes some off, by its place in `nets`, strongest first.
 */
export function opponentMenace(
  opponent: BotOpponent,
  nets: readonly EngineNet[] = ENGINE_NETS,
): Menace {
  const top = MENACE_TOP[opponent.search];
  const { limit } = opponent;
  const nodes =
    limit.kind === "nodes"
      ? limit.nodes
      : (limit.timeMs / 1_000) * COUNTED_PER_SECOND[opponent.search];
  const climbed =
    Math.log(Math.max(nodes, MENACE_FLOOR) / MENACE_FLOOR) / Math.log(top.nodes / MENACE_FLOOR);
  const net = opponentNet(opponent);
  const rank =
    net === null
      ? 0
      : Math.max(
          0,
          nets.findIndex((choice) => choice.name === net),
        );
  const strength = Math.min(1, climbed) * top.reach * Math.max(0.5, 1 - NET_STEP * rank);
  // A hair over, so a stop that lands on a step's edge counts as reaching it.
  return Math.min(4, Math.floor(strength * MENACES.length + 1e-9)) as Menace;
}

/** Whether the board is one the engine has solved, where the bot always plays perfectly. */
export function playsPerfectly(boardSize: number): boolean {
  return boardSize === 3 || boardSize === 5;
}

/**
 * "Minimax, 10,000 positions per move", naming the net when it is not the
 * strongest, "Minimax with run1/g001, …", or "Perfect play" on a solved board.
 */
export function describeOpponent(opponent: BotOpponent, boardSize: number): string {
  if (playsPerfectly(boardSize)) {
    return "Perfect play";
  }
  const net = opponentNet(opponent);
  const search =
    net === null || net === DEFAULT_NET ? searchName(opponent.search) : `Minimax with ${net}`;
  return `${search}, ${formatLimit(opponent.search, opponent.limit)} per move`;
}
