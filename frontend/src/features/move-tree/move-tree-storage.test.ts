import { describe, expect, it } from "vitest";

import { formatSquare, parseSquare, type Square } from "@poe2/rules";

import type { KeyValueStore } from "../../theme/theme.ts";
import {
  browserMoveTreeStorage,
  MAX_SAVED_GAMES,
  MOVE_TREES_STORAGE_KEY,
} from "./move-tree-storage.ts";
import { addLine, leafLines, moveTree, type MoveTree } from "./move-tree.ts";

function moves(notation: string): Square[] {
  return notation.split(" ").map((text) => {
    const square = parseSquare(text);
    if (square === null) {
      throw new RangeError(`${text} is not a square`);
    }
    return square;
  });
}

function lines(tree: MoveTree): string[] {
  return leafLines(tree).map((line) => line.map(formatSquare).join(" "));
}

function memoryStore(): KeyValueStore & { readonly values: Map<string, string> } {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

describe("saved move trees", () => {
  it("keeps the analysis board's tree, branch order included", () => {
    const store = memoryStore();
    const storage = browserMoveTreeStorage({ kind: "analysis", boardSize: 7 }, store);
    let tree = addLine(moveTree(), [], moves("d4 a1 e4"));
    tree = addLine(tree, moves("d4"), moves("b2"));

    storage.write(tree);

    expect(lines(storage.read([]))).toEqual(["d4 a1 e4", "d4 b2"]);
  });

  it("keeps only a game's branches and rebuilds them on its record", () => {
    const store = memoryStore();
    const game = moves("d4 a1 e4 a2");
    const storage = browserMoveTreeStorage({ kind: "game", gameId: "game-1", boardSize: 7 }, store);

    storage.write(addLine(moveTree(game), moves("d4 a1"), moves("g7")));

    expect(store.values.get(MOVE_TREES_STORAGE_KEY)).not.toContain("d4,a1,e4,a2");
    expect(lines(storage.read(game))).toEqual(["d4 a1 e4 a2", "d4 a1 g7"]);
    expect(
      lines(browserMoveTreeStorage({ kind: "analysis", boardSize: 7 }, store).read([])),
    ).toEqual([]);
  });

  it("forgets a scope whose branches were all cleared", () => {
    const store = memoryStore();
    const storage = browserMoveTreeStorage({ kind: "game", gameId: "game-1", boardSize: 7 }, store);
    storage.write(addLine(moveTree(moves("d4")), [], moves("e4")));

    storage.write(moveTree(moves("d4")));

    expect(store.values.get(MOVE_TREES_STORAGE_KEY)).not.toContain("game-1");
  });

  it("keeps the most recently changed games when there are too many", () => {
    const store = memoryStore();
    let time = 0;
    for (let game = 0; game <= MAX_SAVED_GAMES; game += 1) {
      time += 1;
      browserMoveTreeStorage(
        { kind: "game", gameId: `game-${String(game)}`, boardSize: 7 },
        store,
        () => time,
      ).write(addLine(moveTree(), [], moves("d4")));
    }

    const saved = JSON.parse(store.values.get(MOVE_TREES_STORAGE_KEY) ?? "{}") as {
      games: Record<string, unknown>;
    };
    expect(Object.keys(saved.games)).toHaveLength(MAX_SAVED_GAMES);
    expect(saved.games).not.toHaveProperty("game-0");
    expect(saved.games).toHaveProperty(`game-${String(MAX_SAVED_GAMES)}`);
  });

  it("skips damaged or illegal saved lines and survives unreadable storage", () => {
    const store = memoryStore();
    store.setItem(
      MOVE_TREES_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        analysis: { lines: ["d4,a1", "d4,d4", "z9", 7, ""], savedAt: 1 },
        games: { broken: "nope" },
      }),
    );
    const storage = browserMoveTreeStorage({ kind: "analysis", boardSize: 7 }, store);

    expect(lines(storage.read([]))).toEqual(["d4 a1"]);

    store.setItem(MOVE_TREES_STORAGE_KEY, "{not json");
    expect(lines(storage.read([]))).toEqual([]);
    expect(
      lines(browserMoveTreeStorage({ kind: "analysis", boardSize: 7 }, null).read(moves("d4"))),
    ).toEqual(["d4"]);
  });

  it("keeps a separate analysis tree for each board size, and the 7×7 one where it was", () => {
    const store = memoryStore();
    const standard = browserMoveTreeStorage({ kind: "analysis", boardSize: 7 }, store);
    const small = browserMoveTreeStorage({ kind: "analysis", boardSize: 5 }, store);

    standard.write(addLine(moveTree(), [], moves("g7 d4")));
    small.write(addLine(moveTree(), [], moves("c3 e5")));

    expect(lines(standard.read([]))).toEqual(["g7 d4"]);
    expect(lines(small.read([]))).toEqual(["c3 e5"]);
    const saved = JSON.parse(store.values.get(MOVE_TREES_STORAGE_KEY) ?? "{}") as {
      analysis: { lines: string[] };
      analysisBySize: Record<string, { lines: string[] }>;
    };
    expect(saved.analysis.lines).toEqual(["g7,d4"]);
    expect(Object.keys(saved.analysisBySize)).toEqual(["5"]);
  });

  it("reads a game's lines on that game's board, and drops any that leave it", () => {
    const store = memoryStore();
    store.setItem(
      MOVE_TREES_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        analysis: null,
        analysisBySize: { "5": { lines: ["c3,f6", "c3,e5"], savedAt: 1 }, "6": "nope" },
        games: { small: { lines: ["c3,a1", "c3,g7"], savedAt: 1 } },
      }),
    );

    expect(
      lines(
        browserMoveTreeStorage({ kind: "game", gameId: "small", boardSize: 5 }, store).read([]),
      ),
    ).toEqual(["c3 a1"]);
    expect(
      lines(browserMoveTreeStorage({ kind: "analysis", boardSize: 5 }, store).read([])),
    ).toEqual(["c3 e5"]);
  });

  it("still works for the visit when the browser refuses to save", () => {
    const storage = browserMoveTreeStorage(
      { kind: "analysis", boardSize: 7 },
      {
        getItem: () => null,
        setItem: () => {
          throw new DOMException("full", "QuotaExceededError");
        },
      },
    );

    expect(() => {
      storage.write(addLine(moveTree(), [], moves("d4")));
    }).not.toThrow();
  });
});
