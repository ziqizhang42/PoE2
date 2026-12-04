/**
 * Keeps explored lines in this browser: one tree for each size of analysis
 * board and one per replayed game. A game's own moves come from its record, so
 * only the branches added to it are kept.
 */

import {
  BOARD_SIZE,
  cellCount,
  isValidBoardSize,
  parseSquare,
  replay,
  STANDARD_VARIANT,
  type Square,
} from "@poe2/rules";

import { localKeyValueStore, type KeyValueStore } from "../../theme/theme.ts";
import { addLine, isLocked, leafLines, moveTree, positionKey, type MoveTree } from "./move-tree.ts";

export const MOVE_TREES_STORAGE_KEY = "poe2-move-trees";

/** Games whose branches are kept; the least recently changed go first. */
export const MAX_SAVED_GAMES = 30;

/** Enough for any real exploration, while a damaged entry stays cheap to read. */
const MAX_SAVED_LINES = 2_000;

/** Whose lines, on which size of board. A tree's lines are only ever legal on one size. */
export type MoveTreeScope =
  | { readonly kind: "analysis"; readonly boardSize: number }
  | { readonly kind: "game"; readonly gameId: string; readonly boardSize: number };

export interface MoveTreeStorage {
  /** The saved tree, built on `locked`; just `locked` if nothing usable is saved. */
  read(locked: readonly Square[]): MoveTree;
  write(tree: MoveTree): void;
}

interface SavedLines {
  readonly lines: readonly string[];
  readonly savedAt: number;
}

interface SavedTrees {
  readonly version: 1;
  /** The standard board's analysis, where it was kept before other sizes existed. */
  readonly analysis: SavedLines | null;
  /** Analysis on every other size, keyed by the size. */
  readonly analysisBySize: Readonly<Record<string, SavedLines>>;
  readonly games: Readonly<Record<string, SavedLines>>;
}

const EMPTY: SavedTrees = { version: 1, analysis: null, analysisBySize: {}, games: {} };

export function browserMoveTreeStorage(
  scope: MoveTreeScope,
  store: KeyValueStore | null = localKeyValueStore(),
  now: () => number = Date.now,
): MoveTreeStorage {
  return {
    read(locked) {
      const saved = readAll(store);
      const entry =
        scope.kind === "game"
          ? saved.games[scope.gameId]
          : scope.boardSize === BOARD_SIZE
            ? saved.analysis
            : saved.analysisBySize[String(scope.boardSize)];
      return (entry?.lines ?? []).reduce<MoveTree>((tree, text) => {
        const line = parseLine(text, scope.boardSize);
        return line === null ? tree : addLine(tree, [], line);
      }, moveTree(locked));
    },
    write(tree) {
      if (store === null) {
        return;
      }
      const lines = leafLines(tree)
        .filter((line) => !isLocked(tree, line))
        .map(positionKey);
      const entry = lines.length === 0 ? null : { lines, savedAt: now() };
      const saved = readAll(store);
      const next: SavedTrees =
        scope.kind === "game"
          ? { ...saved, games: withGame(saved.games, scope.gameId, entry) }
          : scope.boardSize === BOARD_SIZE
            ? { ...saved, analysis: entry }
            : {
                ...saved,
                analysisBySize: withSize(saved.analysisBySize, scope.boardSize, entry),
              };
      try {
        store.setItem(MOVE_TREES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Storage full or blocked: the tree still works for this visit.
      }
    },
  };
}

function withGame(
  games: Readonly<Record<string, SavedLines>>,
  gameId: string,
  entry: SavedLines | null,
): Record<string, SavedLines> {
  const others = Object.entries(games).filter(([id]) => id !== gameId);
  const kept = entry === null ? others : [...others, [gameId, entry] as const];
  return Object.fromEntries(
    kept.toSorted(([, left], [, right]) => right.savedAt - left.savedAt).slice(0, MAX_SAVED_GAMES),
  );
}

function withSize(
  boards: Readonly<Record<string, SavedLines>>,
  size: number,
  entry: SavedLines | null,
): Record<string, SavedLines> {
  const others = Object.entries(boards).filter(([key]) => key !== String(size));
  return Object.fromEntries(entry === null ? others : [...others, [String(size), entry]]);
}

function readAll(store: KeyValueStore | null): SavedTrees {
  if (store === null) {
    return EMPTY;
  }
  try {
    const raw = store.getItem(MOVE_TREES_STORAGE_KEY);
    return raw === null ? EMPTY : parseSaved(JSON.parse(raw));
  } catch {
    return EMPTY;
  }
}

function parseSaved(value: unknown): SavedTrees {
  if (!isRecord(value) || value["version"] !== 1) {
    return EMPTY;
  }
  const games: Record<string, SavedLines> = {};
  if (isRecord(value["games"])) {
    for (const [id, entry] of Object.entries(value["games"])) {
      const lines = parseSavedLines(entry);
      if (lines !== null) {
        games[id] = lines;
      }
    }
  }
  const analysisBySize: Record<string, SavedLines> = {};
  if (isRecord(value["analysisBySize"])) {
    for (const [size, entry] of Object.entries(value["analysisBySize"])) {
      const lines = parseSavedLines(entry);
      if (lines !== null && isValidBoardSize(Number(size)) && Number(size) !== BOARD_SIZE) {
        analysisBySize[String(Number(size))] = lines;
      }
    }
  }
  return { version: 1, analysis: parseSavedLines(value["analysis"]), analysisBySize, games };
}

function parseSavedLines(value: unknown): SavedLines | null {
  if (!isRecord(value) || !Array.isArray(value["lines"])) {
    return null;
  }
  const savedAt = value["savedAt"];
  const lines = value["lines"]
    .filter((line): line is string => typeof line === "string")
    .slice(0, MAX_SAVED_LINES);
  return { lines, savedAt: typeof savedAt === "number" && Number.isFinite(savedAt) ? savedAt : 0 };
}

/** A saved line, or null if it is not a legal game from the empty board of `size`. */
function parseLine(text: string, size: number): Square[] | null {
  const tokens = text.split(",");
  if (text.length === 0 || !isValidBoardSize(size) || tokens.length > cellCount(size)) {
    return null;
  }
  const line: Square[] = [];
  for (const token of tokens) {
    const square = parseSquare(token, size);
    if (square === null) {
      return null;
    }
    line.push(square);
  }
  // Legality depends on the board alone; the handicap only changes who leads.
  return replay(line, { ...STANDARD_VARIANT, boardSize: size }).ok ? line : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
