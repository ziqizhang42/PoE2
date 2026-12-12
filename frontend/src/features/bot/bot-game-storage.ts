/**
 * Keeps games against the bot, and the last setup, in this browser's local
 * storage. Every saved game is checked when it is read, its moves replayed, so
 * a damaged entry is dropped rather than shown. Other tabs see each change.
 */

import { TimeControlSchema, type TimeControl } from "@poe2/protocol";
import {
  formatSquare,
  isValidVariant,
  parseSquare,
  replay,
  type Player,
  type Square,
  type Variant,
} from "@poe2/rules";

import { localKeyValueStore, type KeyValueStore } from "../../theme/theme.ts";
import { engineSupports } from "../analysis/engine-support.ts";
import { OFFERED_BOARD_SIZES } from "../variant.ts";
import type { BotGame, BotGameOutcome } from "./bot-game.ts";
import { isBotOpponent, type BotOpponent } from "./bot-opponent.ts";

export const BOT_GAMES_STORAGE_KEY = "poe2-bot-games";
export const BOT_SETUP_STORAGE_KEY = "poe2-bot-setup";

/** Finished games kept; the oldest go first. Unfinished games are always kept. */
export const MAX_KEPT_FINISHED_GAMES = 50;

const NO_GAMES: readonly BotGame[] = [];
const OUTCOME_REASONS: readonly BotGameOutcome["reason"][] = [
  "board_full",
  "resignation",
  "timeout",
];

export interface BotGameStore {
  /** Every kept game, newest first. The same array until something changes. */
  games(): readonly BotGame[];
  game(id: string): BotGame | null;
  /**
   * Saves `game`. With `expectedPly`, saves only if the kept game still has
   * that many moves and is unfinished, so two tabs never both play a move.
   */
  save(game: BotGame, expectedPly?: number): boolean;
  remove(id: string): void;
  subscribe(listener: () => void): () => void;
}

export function browserBotGameStore(
  store: KeyValueStore | null = localKeyValueStore(),
  events: Pick<Window, "addEventListener" | "removeEventListener"> | null = globalThis.window ??
    null,
): BotGameStore {
  const listeners = new Set<() => void>();
  let cached: { readonly raw: string | null; readonly games: readonly BotGame[] } | null = null;

  const read = (): readonly BotGame[] => {
    let raw: string | null = null;
    try {
      raw = store?.getItem(BOT_GAMES_STORAGE_KEY) ?? null;
    } catch {
      raw = null;
    }
    if (cached?.raw !== raw) {
      cached = { raw, games: parseGames(raw) };
    }
    return cached.games;
  };

  const write = (games: readonly BotGame[]): boolean => {
    if (store === null) {
      return false;
    }
    try {
      store.setItem(BOT_GAMES_STORAGE_KEY, JSON.stringify(serializeGames(games)));
    } catch {
      return false;
    }
    for (const listener of listeners) {
      listener();
    }
    return true;
  };

  const onStorage = (event: Event): void => {
    if ((event as StorageEvent).key === BOT_GAMES_STORAGE_KEY) {
      for (const listener of listeners) {
        listener();
      }
    }
  };

  return {
    games: read,
    game: (id) => read().find((game) => game.id === id) ?? null,
    save(game, expectedPly) {
      const games = read();
      const kept = games.find((candidate) => candidate.id === game.id);
      if (
        expectedPly !== undefined &&
        (kept === undefined || kept.outcome !== null || kept.moves.length !== expectedPly)
      ) {
        return false;
      }
      const others = games.filter((candidate) => candidate.id !== game.id);
      return write(trim([game, ...others]));
    },
    remove(id) {
      write(read().filter((game) => game.id !== id));
    },
    subscribe(listener) {
      if (listeners.size === 0) {
        events?.addEventListener("storage", onStorage);
      }
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          events?.removeEventListener("storage", onStorage);
        }
      };
    },
  };
}

/** Newest first, all unfinished games and the newest finished ones. */
function trim(games: readonly BotGame[]): readonly BotGame[] {
  const sorted = games.toSorted((left, right) => right.createdAt - left.createdAt);
  let finished = 0;
  return sorted.filter((game) => {
    if (game.outcome === null) {
      return true;
    }
    finished += 1;
    return finished <= MAX_KEPT_FINISHED_GAMES;
  });
}

interface SavedGame extends Omit<BotGame, "moves"> {
  readonly moves: readonly string[];
}

function serializeGames(games: readonly BotGame[]): { version: 1; games: SavedGame[] } {
  return {
    version: 1,
    games: games.map((game) => ({ ...game, moves: game.moves.map(formatSquare) })),
  };
}

function parseGames(raw: string | null): readonly BotGame[] {
  if (raw === null) {
    return NO_GAMES;
  }
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return NO_GAMES;
  }
  if (!isRecord(value) || value["version"] !== 1 || !Array.isArray(value["games"])) {
    return NO_GAMES;
  }
  const seen = new Set<string>();
  const games: BotGame[] = [];
  for (const entry of value["games"]) {
    const game = parseGame(entry);
    if (game !== null && !seen.has(game.id)) {
      seen.add(game.id);
      games.push(game);
    }
  }
  return games.toSorted((left, right) => right.createdAt - left.createdAt);
}

function parseGame(value: unknown): BotGame | null {
  if (!isRecord(value)) {
    return null;
  }
  const { id, humanSeat, opponent, remainingMs, turnStartedAt, createdAt } = value;
  const variant = parseVariant(value["variant"]);
  const timeControl = TimeControlSchema.safeParse(value["timeControl"]);
  if (
    typeof id !== "string" ||
    id.length === 0 ||
    variant === null ||
    !isSeat(humanSeat) ||
    !isBotOpponent(opponent) ||
    !timeControl.success ||
    !isTime(turnStartedAt) ||
    !isTime(createdAt)
  ) {
    return null;
  }
  const timed = timeControl.data.kind === "timed";
  if (timed ? !isDuration(remainingMs) : remainingMs !== null) {
    return null;
  }
  const moves = parseMoves(value["moves"], variant);
  const moveTimesMs = value["moveTimesMs"];
  if (
    moves === null ||
    !Array.isArray(moveTimesMs) ||
    moveTimesMs.length !== moves.length ||
    !moveTimesMs.every(isDuration)
  ) {
    return null;
  }
  const outcome = parseOutcome(value["outcome"]);
  if (outcome === undefined) {
    return null;
  }

  return {
    id,
    variant,
    humanSeat,
    opponent,
    timeControl: timeControl.data,
    moves,
    moveTimesMs,
    remainingMs: remainingMs as number | null,
    turnStartedAt,
    createdAt,
    outcome,
  };
}

function parseVariant(value: unknown): Variant | null {
  if (!isRecord(value)) {
    return null;
  }
  const { boardSize, handicapHalfPoints } = value;
  if (typeof boardSize !== "number" || typeof handicapHalfPoints !== "number") {
    return null;
  }
  const variant: Variant = { boardSize, handicapHalfPoints };
  return OFFERED_BOARD_SIZES.includes(boardSize) &&
    isValidVariant(variant) &&
    engineSupports(variant)
    ? variant
    : null;
}

function parseMoves(value: unknown, variant: Variant): Square[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const moves: Square[] = [];
  for (const text of value) {
    const square = typeof text === "string" ? parseSquare(text, variant.boardSize) : null;
    if (square === null) {
      return null;
    }
    moves.push(square);
  }
  return replay(moves, variant).ok ? moves : null;
}

/** The outcome, null for an unfinished game, or undefined when it is not one. */
function parseOutcome(value: unknown): BotGameOutcome | null | undefined {
  if (value === null) {
    return null;
  }
  if (!isRecord(value)) {
    return undefined;
  }
  const { reason, winner, finishedAt } = value;
  if (
    !OUTCOME_REASONS.some((known) => known === reason) ||
    !(winner === null || isSeat(winner)) ||
    !isTime(finishedAt)
  ) {
    return undefined;
  }
  return { reason: reason as BotGameOutcome["reason"], winner, finishedAt };
}

/** What the setup form starts from: the choices made last time. */
export interface BotSetup {
  readonly seat: Player | "random";
  readonly variant: Variant;
  readonly opponent: BotOpponent;
  readonly timeControl: TimeControl;
}

export function readBotSetup(store: KeyValueStore | null = localKeyValueStore()): BotSetup | null {
  if (store === null) {
    return null;
  }
  try {
    const raw = store.getItem(BOT_SETUP_STORAGE_KEY);
    if (raw === null) {
      return null;
    }
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value)) {
      return null;
    }
    const { seat, opponent } = value;
    const variant = parseVariant(value["variant"]);
    const timeControl = TimeControlSchema.safeParse(value["timeControl"]);
    if (
      !(seat === "random" || isSeat(seat)) ||
      variant === null ||
      !isBotOpponent(opponent) ||
      !timeControl.success
    ) {
      return null;
    }
    return { seat, variant, opponent, timeControl: timeControl.data };
  } catch {
    return null;
  }
}

export function writeBotSetup(
  setup: BotSetup,
  store: KeyValueStore | null = localKeyValueStore(),
): void {
  try {
    store?.setItem(BOT_SETUP_STORAGE_KEY, JSON.stringify(setup));
  } catch {
    // Storage full or blocked: the next visit starts from the defaults.
  }
}

function isSeat(value: unknown): value is Player {
  return value === 1 || value === 2;
}

function isTime(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isDuration(value: unknown): value is number {
  return isTime(value) && value >= 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export const botGameStore: BotGameStore = browserBotGameStore();
