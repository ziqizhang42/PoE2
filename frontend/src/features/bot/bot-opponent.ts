/** How the bot plays: which search, with which of its nets, and what stops each search. */

import type { Evaluator, MctsEvaluator, Search } from "@poe2/engine-wasm";

import {
  DEFAULT_NET,
  defaultNet,
  engineNet,
  SEARCH_NETS,
  type EngineNet,
} from "../analysis/engine-nets.ts";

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
   * The net its search judges positions with, from that search's nets. A
   * game saved before its search had nets to choose has none, and plays the
   * search's strongest, as does a net no longer offered.
   */
  readonly net?: string;
  readonly limit: BotLimit;
}

/**
 * Node limits offered for each search. Minimax counts positions, about four
 * million a second on a desktop, and needs about 50 to finish its first
 * depth. MCTS counts simulations: with its net about 600,000 a second (0.53
 * to 0.62 million in Node with the engine's 0.22.0 and `mcts5/g002`), each
 * worth about ten positions, so its stops start lower; with random playouts
 * about 1.1 million.
 */
export const NODE_STOPS: Readonly<Record<BotSearch, readonly number[]>> = {
  minimax: [
    100, 300, 1_000, 3_000, 10_000, 30_000, 100_000, 300_000, 1_000_000, 3_000_000, 10_000_000,
  ],
  mcts: [10, 30, 100, 300, 1_000, 3_000, 10_000, 30_000, 100_000, 300_000, 1_000_000],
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
  if (net !== undefined && typeof net !== "string") {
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

/** The net the opponent plays with, by name: one of its search's. */
export function opponentNet(opponent: BotOpponent): string {
  return engineNet(opponent.net, opponent.search).name;
}

/**
 * The minimax positions a node of each search is worth with its strongest
 * net: an MCTS simulation with its net about ten. With them a change of
 * search keeps about the same strength.
 */
const SEARCH_WORTH: Readonly<Record<BotSearch, number>> = { minimax: 1, mcts: 10 };

/** The minimax positions a new node limit starts at: Ruthless. */
const DEFAULT_POSITIONS = 10_000;

/**
 * The opponent with another search, on its strongest net, its node limit
 * moved to the stop nearest the same strength.
 */
export function withSearch(opponent: BotOpponent, search: BotSearch): BotOpponent {
  if (opponent.search === search) {
    return opponent;
  }
  const { limit } = opponent;
  const nodes =
    limit.kind === "nodes"
      ? (limit.nodes * SEARCH_WORTH[opponent.search]) / SEARCH_WORTH[search]
      : 0;
  return {
    search,
    net: defaultNet(search),
    limit:
      limit.kind === "nodes"
        ? { kind: "nodes", nodes: nearestStop(NODE_STOPS[search], nodes) }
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
  const nodes = nearestStop(
    NODE_STOPS[opponent.search],
    DEFAULT_POSITIONS / SEARCH_WORTH[opponent.search],
  );
  return withLimit(opponent, kind === "nodes" ? { kind, nodes } : { kind, timeMs: 1_000 });
}

export function searchName(search: BotSearch): string {
  return search === "minimax" ? "Minimax" : "MCTS";
}

/** What each search does to choose a move. How strong a net is, the net choice says. */
export function describeSearch(search: BotSearch): string {
  return search === "minimax"
    ? "Looks ahead through every reply and plays for the most points."
    : "Looks deepest at the likeliest moves and plays for the win.";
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

/**
 * The minimax positions each step past Gentle starts at, one step for each
 * tenfold more search: a game-tree search gains about as much strength from
 * each doubling of its nodes, so equal steps on a log scale are about equal
 * steps in strength. Minimax starts Steady even at its fewest positions.
 * Guesses from playing the bot, there to set the page's tone rather than to
 * measure it, and free to change.
 */
const MENACE_STEPS: readonly [number, number, number, number] = [100, 1_000, 10_000, 100_000];

/**
 * The minimax positions one node is worth, by how its search judges. MCTS's
 * nets made it much stronger: at a tenth of a second a move, natively, its
 * strongest, `mcts5/g002` since the engine's 0.22.0, scored 68% against
 * minimax with its net while searching about a tenth as many nodes, so a
 * simulation is worth at least ten positions, and its first net 71% against
 * random playouts, of which each is worth about a tenth of one. No net costs
 * minimax about two steps: the first net won 92% of its games against the
 * engine before nets.
 */
const POSITIONS_PER_NODE: Readonly<Record<Evaluator | MctsEvaluator, number>> = {
  "pattern-gain": 1,
  "two-ply-closure": 0.01,
  "policy-value": 10,
  "random-playouts": 0.1,
};

/**
 * Nodes a second counted for a time limit, by how the search judges: a
 * quarter of a desktop's, so a slower device still earns the name.
 */
const COUNTED_PER_SECOND: Readonly<Record<Evaluator | MctsEvaluator, number>> = {
  "pattern-gain": 1_000_000,
  "two-ply-closure": 1_000_000,
  "policy-value": 150_000,
  "random-playouts": 275_000,
};

/**
 * What a search given twice the nodes scores against itself, in percent: at
 * a tenth of a second a move, natively, minimax given twice the time scored
 * 55.6%. A gate a net won counts as the doublings of search that would score
 * as much.
 */
const DOUBLING_SCORE_PERCENT = 55.6;

/** A score's log-odds, in which the doublings of search it is worth add up. */
function logOdds(percent: number): number {
  return Math.log(percent / (100 - percent));
}

/**
 * How many times fewer nodes a net down its search's list counts as than the
 * strongest: a halving for each doubling of search the gates between them
 * are worth, so a gate won by 51% costs little and one by 66% three
 * halvings. A net above it that won no gate counts as one.
 */
function netDiscount(search: BotSearch, net: EngineNet): number {
  const offered = SEARCH_NETS[search];
  const doublings = offered
    .slice(0, offered.indexOf(net))
    .reduce(
      (sum, { gateScorePercent }) =>
        sum +
        (gateScorePercent === null
          ? 1
          : logOdds(gateScorePercent) / logOdds(DOUBLING_SCORE_PERCENT)),
      0,
    );
  return 2 ** doublings;
}

/**
 * How hard the bot is to beat: a step up at each of `MENACE_STEPS` its search
 * reaches, counted in minimax positions, and a time limit as the nodes it
 * would reach. A weaker net counts for less, by the gates between it and its
 * search's strongest, and no net least of all.
 */
export function opponentMenace(opponent: BotOpponent): Menace {
  const { limit } = opponent;
  const net = engineNet(opponent.net, opponent.search);
  const nodes =
    limit.kind === "nodes"
      ? limit.nodes
      : (limit.timeMs * COUNTED_PER_SECOND[net.evaluator]) / 1_000;
  const worth =
    POSITIONS_PER_NODE[net.evaluator] /
    (net.sha256 === null ? 1 : netDiscount(opponent.search, net));
  return MENACE_STEPS.filter((start) => nodes * worth >= start).length as Menace;
}

/** Whether the board is one the engine has solved, where the bot always plays perfectly. */
export function playsPerfectly(boardSize: number): boolean {
  return boardSize === 3 || boardSize === 5;
}

/**
 * "Minimax, 10,000 positions per move", naming the net when it is not its
 * search's strongest, "Minimax with run1/g001, …" or "MCTS with no net, …",
 * or "Perfect play" on a solved board.
 */
export function describeOpponent(opponent: BotOpponent, boardSize: number): string {
  if (playsPerfectly(boardSize)) {
    return "Perfect play";
  }
  const net = engineNet(opponent.net, opponent.search);
  const name = searchName(opponent.search);
  const search =
    net.name === defaultNet(opponent.search)
      ? name
      : `${name} with ${net.sha256 === null ? "no net" : net.name}`;
  return `${search}, ${formatLimit(opponent.search, opponent.limit)} per move`;
}
