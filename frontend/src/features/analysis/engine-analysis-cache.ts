import type { Move } from "@poe2/engine-wasm";
import type { Variant } from "@poe2/rules";

import {
  engineIdentity,
  type AnalysisLimit,
  type PositionAnalysisSettings,
} from "./analysis-settings.ts";
import { betterEngineReport, type EngineAnalysisReport } from "./engine-analysis.ts";

export const ENGINE_ANALYSIS_CACHE_TTL_MS = 15 * 60 * 1_000;
export const ENGINE_ANALYSIS_CACHE_MAX_POSITIONS = 128;

export interface CachedEngineAnalysis {
  readonly report: EngineAnalysisReport;
  /**
   * True when the report is exact, or a completed search used at least the
   * requested time, or searched at least the requested nodes.
   */
  readonly satisfiesRequest: boolean;
}

/** The most any completed search of the position has taken. */
interface Completed {
  readonly timeMs: number;
  readonly nodes: number;
}

const NOTHING_COMPLETED: Completed = { timeMs: 0, nodes: 0 };

interface CacheEntry {
  readonly report: EngineAnalysisReport;
  readonly completed: Completed;
  readonly lastUsedAt: number;
}

const cache = new Map<string, CacheEntry>();

/**
 * A small tab-local LRU cache. The board and handicap belong in the key because
 * the same moves are another position on another board, and the engine's
 * evaluations include the handicap. Candidate count does too, because
 * single-PV and Multi-PV searches are different engine requests, and so does
 * the engine, because minimax and MCTS value a position differently, and two
 * nets differently again.
 */
export function readCachedEngineAnalysis(
  variant: Variant,
  moves: readonly Move[],
  settings: PositionAnalysisSettings,
  now = Date.now(),
): CachedEngineAnalysis | null {
  const key = cacheKey(variant, moves, settings);
  const entry = cache.get(key);
  if (entry === undefined) {
    return null;
  }
  if (now - entry.lastUsedAt >= ENGINE_ANALYSIS_CACHE_TTL_MS) {
    cache.delete(key);
    return null;
  }

  const touched = { ...entry, lastUsedAt: now };
  cache.delete(key);
  cache.set(key, touched);
  return {
    report: touched.report,
    satisfiesRequest: touched.report.exact || covers(touched.completed, settings.limit),
  };
}

function covers(completed: Completed, limit: AnalysisLimit): boolean {
  return limit.kind === "time" ? completed.timeMs >= limit.timeMs : completed.nodes >= limit.nodes;
}

/** Keeps a streamed completed depth, without claiming its request finished. */
export function cacheEngineAnalysisProgress(
  variant: Variant,
  moves: readonly Move[],
  settings: PositionAnalysisSettings,
  report: EngineAnalysisReport,
  now = Date.now(),
): EngineAnalysisReport {
  return store(variant, moves, settings, report, NOTHING_COMPLETED, now);
}

/** Records a finished request while retaining any better result, by `betterEngineReport`. */
export function cacheEngineAnalysisResult(
  variant: Variant,
  moves: readonly Move[],
  settings: PositionAnalysisSettings,
  report: EngineAnalysisReport,
  now = Date.now(),
): EngineAnalysisReport {
  const { limit } = settings;
  // A search stopped by time searched the nodes its report counts.
  const completed: Completed =
    limit.kind === "time"
      ? { timeMs: limit.timeMs, nodes: report.nodes }
      : { timeMs: 0, nodes: limit.nodes };
  return store(variant, moves, settings, report, completed, now);
}

/** Test and hot-reload escape hatch; ordinary UI code never needs to clear the cache. */
export function clearEngineAnalysisCache(): void {
  cache.clear();
}

function store(
  variant: Variant,
  moves: readonly Move[],
  settings: PositionAnalysisSettings,
  candidate: EngineAnalysisReport,
  completed: Completed,
  now: number,
): EngineAnalysisReport {
  pruneExpired(now);
  const key = cacheKey(variant, moves, settings);
  const current = cache.get(key);
  const compatibleCurrent =
    current?.report.engineVersion === candidate.engineVersion &&
    current.report.apiVersion === candidate.apiVersion
      ? current
      : undefined;
  const report = betterEngineReport(compatibleCurrent?.report, candidate);
  const before = compatibleCurrent?.completed ?? NOTHING_COMPLETED;
  const next: CacheEntry = {
    report,
    completed: {
      timeMs: Math.max(before.timeMs, completed.timeMs),
      nodes: Math.max(before.nodes, completed.nodes),
    },
    lastUsedAt: now,
  };

  cache.delete(key);
  cache.set(key, next);
  trimOldest();
  return report;
}

function cacheKey(
  variant: Variant,
  moves: readonly Move[],
  settings: PositionAnalysisSettings,
): string {
  return `${String(variant.boardSize)}/${String(variant.handicapHalfPoints)}|${engineIdentity(settings)}|${String(settings.candidateCount)}|${moves.join(",")}`;
}

function pruneExpired(now: number): void {
  for (const [key, entry] of cache) {
    if (now - entry.lastUsedAt >= ENGINE_ANALYSIS_CACHE_TTL_MS) {
      cache.delete(key);
    }
  }
}

function trimOldest(): void {
  while (cache.size > ENGINE_ANALYSIS_CACHE_MAX_POSITIONS) {
    const oldest = cache.keys().next().value as string | undefined;
    if (oldest === undefined) {
      return;
    }
    cache.delete(oldest);
  }
}
