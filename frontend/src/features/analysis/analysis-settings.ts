import type { Search } from "@poe2/engine-wasm";
import { BOARD_SIZE, PLAYER_ONE, PLAYER_TWO, type Player } from "@poe2/rules";

import type { EngineUnit } from "../../board/engine-evaluation.ts";
import { localKeyValueStore, type KeyValueStore } from "../../theme/theme.ts";
import {
  DEFAULT_MCTS_NET,
  DEFAULT_NET,
  defaultNet,
  engineNet,
  isEngineNet,
} from "./engine-nets.ts";

/**
 * How the 7×7 board is searched: minimax, which values a position by its
 * margin, or MCTS, which values it by Player 1's chance of winning. Each
 * judges with a net of its own, or none. 3×3 and 5×5 are solved either way.
 */
export const ANALYSIS_SEARCHES: readonly Search[] = ["minimax", "mcts"];

export const SEARCH_LABELS: Readonly<Record<Search, string>> = { minimax: "Minimax", mcts: "MCTS" };

export function isAnalysisSearch(value: unknown): value is Search {
  return ANALYSIS_SEARCHES.some((search) => search === value);
}

/**
 * Whose side the engine's numbers take: always Player 1's, so plus means
 * Player 1 leads, or the side to move's, so plus means the player about to
 * move leads. Values are kept for Player 1 either way; only their display
 * turns.
 */
export type ValuePerspective = "playerOne" | "sideToMove";

export const VALUE_PERSPECTIVES: readonly ValuePerspective[] = ["playerOne", "sideToMove"];

export function isValuePerspective(value: unknown): value is ValuePerspective {
  return VALUE_PERSPECTIVES.some((perspective) => perspective === value);
}

/** The player whose side the numbers take, in a position where `toMove` moves next. */
export function viewerOf(perspective: ValuePerspective, toMove: Player): Player {
  return perspective === "sideToMove" ? toMove : 1;
}

/** The player whose side the numbers take after `ply` moves; Player 1 moves first. */
export function viewerAtPly(perspective: ValuePerspective, ply: number): Player {
  return viewerOf(perspective, ply % 2 === 0 ? PLAYER_ONE : PLAYER_TWO);
}

/**
 * Which engine a result comes from: its search, with that search's net. Two
 * results compare only when it is the same, so it keys what is kept of them.
 */
export function engineIdentity({
  search = "minimax",
  net,
}: {
  readonly search?: Search | undefined;
  readonly net?: string | undefined;
}): string {
  return `${search} ${engineNet(net, search).name}`;
}

/** What the values of a search on this board count. */
export function engineUnit(search: Search, boardSize: number): EngineUnit {
  return search === "mcts" && boardSize === 7 ? "winRate" : "halfPoints";
}

/** Minimax's counts of candidate lines: each costs it depth, so the engine gives it 5 at most on 7×7. */
export const CANDIDATE_COUNTS = [1, 2, 3, 4, 5] as const;
export type CandidateCount = (typeof CANDIDATE_COUNTS)[number];

/** The most lines minimax gives on 7×7. */
export const MAX_CANDIDATE_COUNT: CandidateCount = 5;

/** Every move: the most lines MCTS gives on 7×7, one a move, since the engine's 0.20.0. */
export const ALL_LINES = 49;

/** MCTS's counts of lines, which cost it nothing: minimax's, then more, then every move. */
export const MCTS_CANDIDATE_COUNTS = [1, 2, 3, 4, 5, 10, 20, ALL_LINES] as const;
export type MctsCandidateCount = (typeof MCTS_CANDIDATE_COUNTS)[number];

/**
 * MCTS shows its moves by count and by the share of its simulations each got:
 * up to its count of them, each with at least that share. Its net puts most
 * of a search on one move, about 90% to 100% of a second's once the game is
 * under way, so 10%, its default, often shows that move alone. "any" asks no
 * share, so with every line it shows every move the engine gives, each one it
 * visited.
 */
export const MCTS_LINE_SHARES = ["10%", "3%", "1%", "0.1%", "any"] as const;
export type MctsLineShare = (typeof MCTS_LINE_SHARES)[number];

/**
 * The candidate lines a search shows: up to `count`, and with MCTS only those
 * with at least `share` of its simulations; minimax has none, so no share.
 */
export interface CandidateLines {
  /** Minimax's are `CandidateCount`s; MCTS has more. */
  readonly count: MctsCandidateCount;
  readonly share: MctsLineShare | null;
}

/** Friendly, non-linear stops keep both short and very long searches practical. */
export const ANALYSIS_TIME_CHOICES = [
  { timeMs: 1_000, label: "1 second", shortLabel: "1 sec" },
  { timeMs: 2_000, label: "2 seconds", shortLabel: "2 sec" },
  { timeMs: 5_000, label: "5 seconds", shortLabel: "5 sec" },
  { timeMs: 10_000, label: "10 seconds", shortLabel: "10 sec" },
  { timeMs: 20_000, label: "20 seconds", shortLabel: "20 sec" },
  { timeMs: 30_000, label: "30 seconds", shortLabel: "30 sec" },
  { timeMs: 60_000, label: "1 minute", shortLabel: "1 min" },
  { timeMs: 120_000, label: "2 minutes", shortLabel: "2 min" },
  { timeMs: 300_000, label: "5 minutes", shortLabel: "5 min" },
  { timeMs: 600_000, label: "10 minutes", shortLabel: "10 min" },
  { timeMs: 1_800_000, label: "30 minutes", shortLabel: "30 min" },
  { timeMs: 3_600_000, label: "1 hour", shortLabel: "1 hr" },
  { timeMs: 7_200_000, label: "2 hours", shortLabel: "2 hr" },
  { timeMs: 14_400_000, label: "4 hours", shortLabel: "4 hr" },
  { timeMs: 28_800_000, label: "8 hours", shortLabel: "8 hr" },
  { timeMs: 43_200_000, label: "12 hours", shortLabel: "12 hr" },
] as const;

export type AnalysisTimeMs = (typeof ANALYSIS_TIME_CHOICES)[number]["timeMs"];

export const MAX_ANALYSIS_TIME_MS: AnalysisTimeMs = 43_200_000;

/**
 * Node limits, in steps of about three. Minimax searches about four million
 * positions a second on one desktop thread, so the largest takes about seven
 * hours there; a search under a node limit stops at the longest time anyway.
 */
export const ANALYSIS_NODE_CHOICES = [
  1_000, 3_000, 10_000, 30_000, 100_000, 300_000, 1_000_000, 3_000_000, 10_000_000, 30_000_000,
  100_000_000, 300_000_000, 1_000_000_000, 3_000_000_000, 10_000_000_000, 30_000_000_000,
  100_000_000_000,
] as const;

export type AnalysisNodes = (typeof ANALYSIS_NODE_CHOICES)[number];

/**
 * What ends a search: a time, or a count of the positions searched, or with
 * MCTS of the simulations. Minimax searches under a node limit on one thread,
 * whatever the threads setting; MCTS searches on all of them.
 */
export type AnalysisLimitKind = "time" | "nodes";

export const ANALYSIS_LIMIT_KINDS: readonly AnalysisLimitKind[] = ["time", "nodes"];

export type AnalysisLimit =
  | { readonly kind: "time"; readonly timeMs: AnalysisTimeMs }
  | { readonly kind: "nodes"; readonly nodes: AnalysisNodes };

/** The 7×7 search table's sizes, in MiB: the engine rounds any other size down to one of these. */
export const HASH_SIZES_MB = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048] as const;
export type HashMb = (typeof HASH_SIZES_MB)[number];

/**
 * The engine starts no more threads than this, whatever the device has. A
 * browser usually allows fewer: as many as the processors it reports.
 */
export const MAX_ENGINE_THREADS = 256;

/**
 * Live analysis and game analysis each stop at a time or at a node count. Both
 * values are kept, so switching between them brings the other one back.
 */
export interface EngineSettings {
  readonly search: Search;
  /** The net minimax judges positions with. */
  readonly net: string;
  /** The net MCTS judges positions with, kept apart so a switch of search brings each back. */
  readonly mctsNet: string;
  readonly perspective: ValuePerspective;
  /** Minimax's candidate lines. */
  readonly candidateCount: CandidateCount;
  /** The most candidate lines MCTS shows, kept apart from minimax's as its net is. */
  readonly mctsCandidateCount: MctsCandidateCount;
  /** The share of MCTS's simulations a move needs to be shown. */
  readonly mctsLineShare: MctsLineShare;
  readonly liveAnalysisBy: AnalysisLimitKind;
  readonly liveAnalysisTimeMs: AnalysisTimeMs;
  readonly liveAnalysisNodes: AnalysisNodes;
  readonly gameAnalysisBy: AnalysisLimitKind;
  readonly gameAnalysisTimeMs: AnalysisTimeMs;
  readonly gameAnalysisNodes: AnalysisNodes;
  /**
   * Threads asked of the 7×7 engine. It gets at most what the browser allows,
   * and the 3×3 and 5×5 boards, which are solved, always run on one.
   */
  readonly threads: number;
  /** The 7×7 search table. The 3×3 and 5×5 boards do not use it. */
  readonly hashMb: HashMb;
}

/** Request settings at the engine boundary. */
export interface PositionAnalysisSettings {
  /** The lines asked of the engine, `multiPv`. */
  readonly candidateCount: number;
  readonly limit: AnalysisLimit;
  /**
   * The search the engine was set up with; minimax when left out. A request
   * cannot choose it, but a result is only worth as much as its search.
   */
  readonly search?: Search;
  /** The search's net, which the engine was set up with too; its strongest when left out. */
  readonly net?: string;
}

export const DEFAULT_ENGINE_SETTINGS: EngineSettings = {
  search: "minimax",
  net: DEFAULT_NET,
  mctsNet: DEFAULT_MCTS_NET,
  perspective: "playerOne",
  candidateCount: 1,
  mctsCandidateCount: 5,
  mctsLineShare: "10%",
  liveAnalysisBy: "time",
  liveAnalysisTimeMs: 1_000,
  liveAnalysisNodes: 1_000_000,
  gameAnalysisBy: "time",
  gameAnalysisTimeMs: 1_000,
  gameAnalysisNodes: 1_000_000,
  threads: 1,
  hashMb: 64,
};

export const DEFAULT_POSITION_ANALYSIS_SETTINGS: PositionAnalysisSettings = {
  candidateCount: 1,
  limit: { kind: "time", timeMs: DEFAULT_ENGINE_SETTINGS.liveAnalysisTimeMs },
};

export const ENGINE_SETTINGS_STORAGE_KEY = "poe2-engine-settings";

export interface EngineSettingsStorage {
  read(): EngineSettings | null;
  write(settings: EngineSettings): void;
}

export function positionAnalysisSettings(
  limit: AnalysisLimit,
  {
    candidateCount = 1,
    search = "minimax",
    net = defaultNet(search),
  }: {
    readonly candidateCount?: number;
    readonly search?: Search;
    readonly net?: string;
  } = {},
): PositionAnalysisSettings {
  return { candidateCount, limit, search, net };
}

/** The net of the search the settings choose. */
export function searchNet(settings: Pick<EngineSettings, "search" | "net" | "mctsNet">): string {
  return settings.search === "mcts" ? settings.mctsNet : settings.net;
}

/** The candidate lines of the search the settings choose. */
export function searchLines(
  settings: Pick<
    EngineSettings,
    "search" | "candidateCount" | "mctsCandidateCount" | "mctsLineShare"
  >,
): CandidateLines {
  return settings.search === "mcts"
    ? { count: settings.mctsCandidateCount, share: settings.mctsLineShare }
    : { count: settings.candidateCount, share: null };
}

/**
 * The lines to ask the engine for on a `boardSize` board: minimax's count,
 * since each line costs it depth, and for MCTS on 7×7, whose lines cost it
 * nothing, every move, so that neither its count nor its share searches
 * again. The solved boards, which either search reads from the same table,
 * have their count, and no more lines than squares.
 */
export function requestedLineCount(lines: CandidateLines, boardSize: number): number {
  const wanted = lines.share !== null && boardSize === BOARD_SIZE ? ALL_LINES : lines.count;
  return Math.min(wanted, boardSize * boardSize);
}

/** A share of the simulations, from 0 to 1; "any" is 0, which every move has. */
export function shareFraction(share: MctsLineShare): number {
  return share === "any" ? 0 : Number.parseFloat(share) / 100;
}

/**
 * "1 line"; with MCTS's share too, "3 lines · ≥1% sims" or "all lines · ≥10% sims",
 * and with any share, its lines alone: "all lines".
 */
export function formatCandidateLines({ count, share }: CandidateLines): string {
  const lines = formatLineCount(count);
  return share === null || share === "any" ? lines : `${lines} · ≥${share} sims`;
}

/** "1 line", "3 lines", or for every move "all lines". */
export function formatLineCount(count: number): string {
  return count === ALL_LINES ? "all lines" : `${String(count)} ${count === 1 ? "line" : "lines"}`;
}

/** The limit of one kind, from the time and node count kept for it. */
export function analysisLimit(
  kind: AnalysisLimitKind,
  timeMs: AnalysisTimeMs,
  nodes: AnalysisNodes,
): AnalysisLimit {
  return kind === "time" ? { kind, timeMs } : { kind, nodes };
}

export function liveAnalysisLimit(settings: EngineSettings): AnalysisLimit {
  return analysisLimit(
    settings.liveAnalysisBy,
    settings.liveAnalysisTimeMs,
    settings.liveAnalysisNodes,
  );
}

export function gameAnalysisLimit(settings: EngineSettings): AnalysisLimit {
  return analysisLimit(
    settings.gameAnalysisBy,
    settings.gameAnalysisTimeMs,
    settings.gameAnalysisNodes,
  );
}

/**
 * "1 sec" or "1M nodes"; "1 second" or "1 million nodes" in full. MCTS counts
 * simulations, "sims" for short, where minimax counts nodes.
 */
export function formatAnalysisLimit(
  limit: AnalysisLimit,
  style: "long" | "short" = "long",
  search: Search = "minimax",
): string {
  return limit.kind === "time"
    ? formatAnalysisTime(limit.timeMs, style)
    : formatAnalysisNodes(limit.nodes, style, search);
}

/** What a search's node limit counts, in full or for short. */
export function nodeName(search: Search, style: "long" | "short" = "long"): string {
  return search === "minimax" ? "nodes" : style === "short" ? "sims" : "simulations";
}

export function analysisTimeIndex(timeMs: AnalysisTimeMs): number {
  return ANALYSIS_TIME_CHOICES.findIndex((choice) => choice.timeMs === timeMs);
}

export function analysisTimeAt(index: number): AnalysisTimeMs {
  const bounded = Math.max(0, Math.min(ANALYSIS_TIME_CHOICES.length - 1, Math.round(index)));
  return ANALYSIS_TIME_CHOICES[bounded]!.timeMs;
}

export function formatAnalysisTime(
  timeMs: AnalysisTimeMs,
  style: "long" | "short" = "long",
): string {
  const choice =
    ANALYSIS_TIME_CHOICES.find((candidate) => candidate.timeMs === timeMs) ??
    ANALYSIS_TIME_CHOICES[0];
  return style === "short" ? choice.shortLabel : choice.label;
}

export function analysisNodesIndex(nodes: AnalysisNodes): number {
  return ANALYSIS_NODE_CHOICES.indexOf(nodes);
}

export function analysisNodesAt(index: number): AnalysisNodes {
  const bounded = Math.max(0, Math.min(ANALYSIS_NODE_CHOICES.length - 1, Math.round(index)));
  return ANALYSIS_NODE_CHOICES[bounded]!;
}

const COMPACT_SHORT = new Intl.NumberFormat("en", { notation: "compact" });
const COMPACT_LONG = new Intl.NumberFormat("en", { notation: "compact", compactDisplay: "long" });

/** "300K nodes", or "300 thousand nodes" in full; simulations for MCTS. */
export function formatAnalysisNodes(
  nodes: AnalysisNodes,
  style: "long" | "short" = "long",
  search: Search = "minimax",
): string {
  return `${(style === "short" ? COMPACT_SHORT : COMPACT_LONG).format(nodes)} ${nodeName(search, style)}`;
}

export function isAnalysisNodes(value: unknown): value is AnalysisNodes {
  return ANALYSIS_NODE_CHOICES.some((choice) => choice === value);
}

export function isAnalysisLimitKind(value: unknown): value is AnalysisLimitKind {
  return ANALYSIS_LIMIT_KINDS.some((kind) => kind === value);
}

export function isAnalysisTimeMs(value: unknown): value is AnalysisTimeMs {
  return ANALYSIS_TIME_CHOICES.some((choice) => choice.timeMs === value);
}

export function isCandidateCount(value: unknown): value is CandidateCount {
  return CANDIDATE_COUNTS.some((candidate) => candidate === value);
}

export function isMctsCandidateCount(value: unknown): value is MctsCandidateCount {
  return MCTS_CANDIDATE_COUNTS.some((candidate) => candidate === value);
}

export function isMctsLineShare(value: unknown): value is MctsLineShare {
  return MCTS_LINE_SHARES.some((share) => share === value);
}

export function isEngineThreads(value: unknown): value is number {
  return (
    Number.isInteger(value) && (value as number) >= 1 && (value as number) <= MAX_ENGINE_THREADS
  );
}

export function isHashMb(value: unknown): value is HashMb {
  return HASH_SIZES_MB.some((size) => size === value);
}

/**
 * The memory a 7×7 engine takes when it is created, in MiB, as the package
 * documents it: 16 for the engine, the table, and 2 for each thread after the
 * first. MCTS sets aside 1/256 of its tree again, to prune it once it is full,
 * counted here in whole MiB.
 */
export function engineMemoryMb(
  threads: number,
  hashMb: HashMb,
  search: Search = "minimax",
): number {
  const pruning = search === "mcts" ? Math.ceil(hashMb / 256) : 0;
  return 16 + hashMb + pruning + 2 * (threads - 1);
}

function readEngineSettings(value: unknown): EngineSettings | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const candidate = value as Partial<EngineSettings>;
  // Settings saved before a field existed take its default.
  const search = candidate.search ?? DEFAULT_ENGINE_SETTINGS.search;
  const perspective = candidate.perspective ?? DEFAULT_ENGINE_SETTINGS.perspective;
  const candidateCount = candidate.candidateCount ?? DEFAULT_ENGINE_SETTINGS.candidateCount;
  const threads = candidate.threads ?? DEFAULT_ENGINE_SETTINGS.threads;
  const hashMb = candidate.hashMb ?? DEFAULT_ENGINE_SETTINGS.hashMb;
  const liveAnalysisBy = candidate.liveAnalysisBy ?? DEFAULT_ENGINE_SETTINGS.liveAnalysisBy;
  const liveAnalysisNodes =
    candidate.liveAnalysisNodes ?? DEFAULT_ENGINE_SETTINGS.liveAnalysisNodes;
  const gameAnalysisBy = candidate.gameAnalysisBy ?? DEFAULT_ENGINE_SETTINGS.gameAnalysisBy;
  const gameAnalysisNodes =
    candidate.gameAnalysisNodes ?? DEFAULT_ENGINE_SETTINGS.gameAnalysisNodes;
  if (
    !isAnalysisSearch(search) ||
    !isValuePerspective(perspective) ||
    !isCandidateCount(candidateCount) ||
    !isAnalysisLimitKind(liveAnalysisBy) ||
    !isAnalysisTimeMs(candidate.liveAnalysisTimeMs) ||
    !isAnalysisNodes(liveAnalysisNodes) ||
    !isAnalysisLimitKind(gameAnalysisBy) ||
    !isAnalysisTimeMs(candidate.gameAnalysisTimeMs) ||
    !isAnalysisNodes(gameAnalysisNodes) ||
    !isEngineThreads(threads) ||
    !isHashMb(hashMb)
  ) {
    return null;
  }
  return {
    search,
    // A net no longer offered leaves the rest of the settings as they were.
    net: isEngineNet(candidate.net, "minimax") ? candidate.net : DEFAULT_NET,
    mctsNet: isEngineNet(candidate.mctsNet, "mcts") ? candidate.mctsNet : DEFAULT_MCTS_NET,
    perspective,
    candidateCount,
    // Like a net, MCTS's lines fall back to their default alone when not offered.
    mctsCandidateCount: isMctsCandidateCount(candidate.mctsCandidateCount)
      ? candidate.mctsCandidateCount
      : DEFAULT_ENGINE_SETTINGS.mctsCandidateCount,
    mctsLineShare: isMctsLineShare(candidate.mctsLineShare)
      ? candidate.mctsLineShare
      : DEFAULT_ENGINE_SETTINGS.mctsLineShare,
    liveAnalysisBy,
    liveAnalysisTimeMs: candidate.liveAnalysisTimeMs,
    liveAnalysisNodes,
    gameAnalysisBy,
    gameAnalysisTimeMs: candidate.gameAnalysisTimeMs,
    gameAnalysisNodes,
    threads,
    hashMb,
  };
}

export function browserEngineSettingsStorage(
  store: KeyValueStore | null = localKeyValueStore(),
): EngineSettingsStorage {
  return {
    read() {
      if (store === null) {
        return null;
      }

      try {
        const raw = store.getItem(ENGINE_SETTINGS_STORAGE_KEY);
        if (raw === null) {
          return null;
        }
        const parsed: unknown = JSON.parse(raw);
        return readEngineSettings(parsed);
      } catch {
        return null;
      }
    },
    write(settings) {
      if (store === null) {
        return;
      }

      try {
        store.setItem(ENGINE_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
      } catch {}
    },
  };
}
