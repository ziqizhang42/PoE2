/**
 * How the Engine card shows a search under way: a line under its header, its
 * own top edge, a ring around the depth beside the value, or not at all.
 */
export type SearchProgressStyle = "line" | "edge" | "ring" | "off";

export const SEARCH_PROGRESS_STYLES: readonly SearchProgressStyle[] = [
  "line",
  "edge",
  "ring",
  "off",
];

export const DEFAULT_SEARCH_PROGRESS_STYLE: SearchProgressStyle = "line";

/** What stops a search: its time, or its count of positions (MCTS: the root's visits). */
export type SearchLimit =
  | { readonly kind: "time"; readonly timeMs: number }
  | { readonly kind: "nodes"; readonly nodes: number };

/**
 * One of a run of searches drawn as one bar, as a whole game's analysis
 * searches its positions in turn: `before` of the `of` are done.
 */
export interface SearchSpan {
  readonly before: number;
  readonly of: number;
}

/**
 * What a progress bar follows: a search waiting for the engine, one under way,
 * or how the last one ended. `id` tells one search, or run of searches, from
 * the next, so the bar starts again for each. Times are `performance.now()`.
 */
export type SearchMotion =
  | { readonly phase: "waiting"; readonly id: number; readonly span?: SearchSpan }
  | {
      readonly phase: "searching";
      readonly id: number;
      readonly startedAt: number;
      /** Null when only the search's own end stops it, as on the solved boards. */
      readonly limit: SearchLimit | null;
      /** The latest report's nodes, carried-over MCTS simulations included. */
      readonly nodes: number;
      /** How many reports have come, each a completed depth or a new best move. */
      readonly reports: number;
      readonly reportedAt: number;
      /** The search's rate so far, to carry the bar on between reports. */
      readonly nodesPerSecond: number | null;
      readonly span?: SearchSpan;
    }
  | {
      readonly phase: "ended";
      readonly id: number;
      /** It used its limit, solved the position first, or was stopped or failed. */
      readonly how: "limit" | "solved" | "stopped";
      readonly elapsedMs: number;
      readonly span?: SearchSpan;
    };

/** A search over this quickly draws no bar: there was nothing to wait for. */
export const INSTANT_SEARCH_MS = 200;

/** How much of a node limit the bar may show before the search says it is done. */
const NODE_ESTIMATE_CAP = 0.995;

/**
 * How much of its limit one search has used at `now`, 0 to 1, or null when
 * there is no telling: while it waits, or with nothing but its end to stop it.
 * Between reports, a node limit is carried on at the search's rate.
 */
export function searchFraction(motion: SearchMotion, now: number): number | null {
  if (motion.phase === "ended") {
    return motion.how === "stopped" ? null : 1;
  }
  if (motion.phase === "waiting" || motion.limit === null) {
    return null;
  }
  if (motion.limit.kind === "time") {
    return clamp((now - motion.startedAt) / motion.limit.timeMs, 1);
  }
  const sinceReport = Math.max(0, now - motion.reportedAt) / 1_000;
  const estimated = motion.nodes + (motion.nodesPerSecond ?? 0) * sinceReport;
  return clamp(estimated / motion.limit.nodes, NODE_ESTIMATE_CAP);
}

/**
 * The bar's share at `now`: the search's own, or, within a run of searches,
 * the run's. A run in its gaps between searches holds what it has done.
 */
export function spannedFraction(motion: SearchMotion, now: number): number | null {
  const own = searchFraction(motion, now);
  const { span } = motion;
  if (span === undefined || span.of <= 0) {
    return own;
  }
  if (motion.phase === "ended") {
    return own === null ? null : 1;
  }
  return clamp((span.before + (own ?? 0)) / span.of, 1);
}

/** What a bar shows for `motion`, for its `data-search` attribute. */
export type SearchBarState =
  | "waiting"
  | "searching"
  | "finished"
  | "solved"
  | "stopped"
  /** Over before it was worth drawing. */
  | "instant";

export function searchBarState(motion: SearchMotion): SearchBarState {
  if (motion.phase !== "ended") {
    return motion.phase;
  }
  if (motion.span === undefined && motion.elapsedMs < INSTANT_SEARCH_MS) {
    return "instant";
  }
  return motion.how === "limit" ? "finished" : motion.how;
}

function clamp(value: number, most: number): number {
  return Number.isFinite(value) ? Math.min(most, Math.max(0, value)) : 0;
}
