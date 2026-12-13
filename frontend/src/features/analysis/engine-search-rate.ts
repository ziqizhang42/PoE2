import type { AnalysisSuccess } from "@poe2/engine-wasm";

const COMPACT_NUMBER = new Intl.NumberFormat("en", {
  notation: "compact",
  maximumFractionDigits: 1,
});

/** Average throughput through the most recently completed search depth. */
export function calculateNodesPerSecond(nodes: number, elapsedMs: number): number | null {
  if (!Number.isFinite(nodes) || nodes < 0 || !Number.isFinite(elapsedMs) || elapsedMs <= 0) {
    return null;
  }

  return Math.round((nodes * 1_000) / elapsedMs);
}

/** Where a search's throughput is counted from: its nodes and time then. */
export interface RateOrigin {
  readonly nodes: number;
  readonly elapsedMs: number;
}

const SEARCH_START: RateOrigin = { nodes: 0, elapsedMs: 0 };

/**
 * Where to count a search's throughput from, given its first report. Minimax
 * counts from the start. MCTS's nodes include the simulations it carried over
 * from the search before, which its first report already holds, so it counts
 * from there.
 */
export function rateOrigin(first: AnalysisSuccess, elapsedMs: number): RateOrigin {
  return first.lines[0]?.winRate === undefined ? SEARCH_START : { nodes: first.nodes, elapsedMs };
}

/** The search's throughput since `origin`, or null before any time has passed. */
export function nodesPerSecondSince(
  origin: RateOrigin,
  nodes: number,
  elapsedMs: number,
): number | null {
  return calculateNodesPerSecond(nodes - origin.nodes, elapsedMs - origin.elapsedMs);
}

export function formatNodesPerSecond(nodesPerSecond: number): string {
  return COMPACT_NUMBER.format(nodesPerSecond);
}
