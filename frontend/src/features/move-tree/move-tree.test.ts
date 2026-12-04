import { describe, expect, it } from "vitest";

import { formatSquare, parseSquare, type Square } from "@poe2/rules";

import {
  addLine,
  addLineAt,
  canPromote,
  clearBranches,
  cursorPath,
  cursorTo,
  hasBranches,
  hasPath,
  isLocked,
  isMainLine,
  leafLines,
  lockedPly,
  mainContinuation,
  moveTree,
  nextMoves,
  playAt,
  positionKey,
  promoteBranch,
  removeBranch,
  seekCursor,
  settleCursor,
  siblingPath,
  type MoveTree,
  type TreeCursor,
} from "./move-tree.ts";

function moves(notation: string): Square[] {
  if (notation === "") {
    return [];
  }
  return notation.split(" ").map((text) => {
    const square = parseSquare(text);
    if (square === null) {
      throw new RangeError(`${text} is not a square`);
    }
    return square;
  });
}

function square(notation: string): Square {
  const [only] = moves(notation);
  if (only === undefined) {
    throw new RangeError("expected one square");
  }
  return only;
}

function text(path: readonly Square[]): string {
  return path.map(formatSquare).join(" ");
}

function lines(tree: MoveTree): string[] {
  return leafLines(tree).map(text);
}

function cursor(line: string, ply: number): TreeCursor {
  return { line: moves(line), ply };
}

describe("a move tree", () => {
  it("names a position by the moves that reach it", () => {
    expect(positionKey([])).toBe("");
    expect(positionKey(moves("d4 a1"))).toBe("d4,a1");
  });

  it("reuses explored moves and adds new ones as branches after them", () => {
    let tree = addLine(moveTree(), [], moves("d4 a1 e4"));
    tree = addLine(tree, moves("d4 a1"), moves("g7 a2"));
    tree = addLine(tree, [], moves("d4 a1 e4"));

    expect(lines(tree)).toEqual(["d4 a1 e4", "d4 a1 g7 a2"]);
    expect(nextMoves(tree, moves("d4 a1")).map(formatSquare)).toEqual(["e4", "g7"]);
    expect(text(mainContinuation(tree, moves("d4")))).toBe("a1 e4");
    expect(isMainLine(tree, moves("d4 a1 e4"))).toBe(true);
    expect(isMainLine(tree, moves("d4 a1 g7"))).toBe(false);
    expect(hasPath(tree, moves("d4 a1 g7 a2"))).toBe(true);
    expect(hasPath(tree, moves("d4 a2"))).toBe(false);
  });

  it("returns the same tree when nothing new is added", () => {
    const tree = addLine(moveTree(), [], moves("d4 a1"));

    expect(addLine(tree, [], moves("d4"))).toBe(tree);
  });

  it("removes a branch and everything after it", () => {
    let tree = addLine(moveTree(), [], moves("d4 a1 e4 a2"));
    tree = addLine(tree, moves("d4 a1"), moves("g7 a7"));
    tree = addLine(tree, moves("d4 a1 g7"), moves("b7"));

    const pruned = removeBranch(tree, moves("d4 a1 g7"));

    expect(lines(pruned)).toEqual(["d4 a1 e4 a2"]);
    expect([...pruned.children.keys()].some((key) => key.startsWith("d4,a1,g7"))).toBe(false);
    expect(lines(removeBranch(tree, moves("d4")))).toEqual([]);
    expect(removeBranch(tree, [])).toBe(tree);
  });

  it("promotes a branch to the main line at every fork along it", () => {
    let tree = addLine(moveTree(), [], moves("d4 a1 e4"));
    tree = addLine(tree, moves("d4 a1"), moves("g7 a2"));
    tree = addLine(tree, moves("d4 a1 g7"), moves("b7"));

    const promoted = promoteBranch(tree, moves("d4 a1 g7 b7"));

    expect(isMainLine(promoted, moves("d4 a1 g7 b7"))).toBe(true);
    expect(lines(promoted)).toEqual(["d4 a1 g7 b7", "d4 a1 g7 a2", "d4 a1 e4"]);
    expect(canPromote(promoted, moves("d4 a1 g7 b7"))).toBe(false);
  });

  it("clears back to nothing, or to the recorded game", () => {
    const explored = addLine(moveTree(), [], moves("d4 a1"));
    const game = addLine(moveTree(moves("d4 a1 e4")), moves("d4"), moves("b2"));

    expect(lines(clearBranches(explored))).toEqual([]);
    expect(lines(clearBranches(game))).toEqual(["d4 a1 e4"]);
    expect(hasBranches(game)).toBe(true);
    expect(hasBranches(clearBranches(game))).toBe(false);
  });

  it("rebuilds the same tree from its lines in order", () => {
    let tree = addLine(moveTree(), [], moves("d4 a1 e4"));
    tree = addLine(tree, [], moves("c3 b3"));
    tree = addLine(tree, moves("d4"), moves("b2"));
    tree = promoteBranch(tree, moves("c3"));

    const rebuilt = leafLines(tree).reduce((built, line) => addLine(built, [], line), moveTree());

    expect(rebuilt.children).toEqual(tree.children);
  });

  it("steps between the moves played from the same position", () => {
    let tree = addLine(moveTree(), [], moves("d4 a1"));
    tree = addLine(tree, moves("d4"), moves("b2"));
    tree = addLine(tree, moves("d4"), moves("c2"));

    expect(text(siblingPath(tree, moves("d4 a1"), 1) ?? [])).toBe("d4 b2");
    expect(text(siblingPath(tree, moves("d4 b2"), 1) ?? [])).toBe("d4 c2");
    expect(siblingPath(tree, moves("d4 c2"), 1)).toBe(null);
    expect(siblingPath(tree, moves("d4 a1"), -1)).toBe(null);
    expect(siblingPath(tree, [], 1)).toBe(null);
  });
});

describe("a locked game", () => {
  const game = moves("d4 a1 e4 a2");

  it("stays the main line and cannot be removed", () => {
    const tree = addLine(moveTree(game), moves("d4 a1"), moves("g7"));

    expect(isLocked(tree, moves("d4 a1"))).toBe(true);
    expect(isLocked(tree, moves("d4 a1 g7"))).toBe(false);
    expect(lockedPly(tree, moves("d4 a1 g7"))).toBe(2);
    expect(removeBranch(tree, moves("d4 a1 e4"))).toBe(tree);
    expect(lines(removeBranch(tree, moves("d4 a1 g7")))).toEqual(["d4 a1 e4 a2"]);
  });

  it("is never pushed out of first place by a promotion", () => {
    let tree = addLine(moveTree(game), moves("d4 a1"), moves("g7 b7"));
    tree = addLine(tree, moves("d4 a1 g7"), moves("c7"));

    expect(canPromote(tree, moves("d4 a1 g7"))).toBe(false);
    const promoted = promoteBranch(tree, moves("d4 a1 g7 c7"));

    expect(isMainLine(promoted, game)).toBe(true);
    expect(nextMoves(promoted, moves("d4 a1 g7")).map(formatSquare)).toEqual(["c7", "b7"]);
  });
});

describe("the cursor", () => {
  it("keeps the line when moving to a position on it", () => {
    const tree = addLine(addLine(moveTree(), [], moves("d4 a1 e4")), moves("d4"), moves("b2"));
    const at = cursor("d4 a1 e4", 3);

    expect(cursorTo(tree, at, moves("d4"))).toEqual(cursor("d4 a1 e4", 1));
    expect(cursorTo(tree, at, moves("d4 b2"))).toEqual(cursor("d4 b2", 2));
  });

  it("follows the main line on from a position off the line", () => {
    let tree = addLine(moveTree(), [], moves("d4 a1"));
    tree = addLine(tree, moves("d4"), moves("b2 e4 c3"));

    expect(cursorTo(tree, cursor("d4 a1", 2), moves("d4 b2"))).toEqual(cursor("d4 b2 e4 c3", 2));
  });

  it("moves along its line within its ends", () => {
    const at = cursor("d4 a1 e4", 1);

    expect(seekCursor(at, 3)).toEqual(cursor("d4 a1 e4", 3));
    expect(seekCursor(at, 9)).toEqual(cursor("d4 a1 e4", 3));
    expect(seekCursor(at, -2)).toEqual(cursor("d4 a1 e4", 0));
    expect(seekCursor(at, Number.NaN)).toBe(at);
    expect(cursorPath(at).map(formatSquare)).toEqual(["d4"]);
  });

  it("goes forward along a move already explored instead of branching", () => {
    const tree = addLine(moveTree(), [], moves("d4 a1 e4"));
    const played = playAt(tree, cursor("d4 a1 e4", 1), square("a1"));

    expect(played.tree).toBe(tree);
    expect(played.cursor).toEqual(cursor("d4 a1 e4", 2));
  });

  it("branches on a new move and keeps the old line in the tree", () => {
    const tree = addLine(moveTree(), [], moves("d4 a1 e4"));
    const played = playAt(tree, cursor("d4 a1 e4", 2), square("g7"));

    expect(lines(played.tree)).toEqual(["d4 a1 e4", "d4 a1 g7"]);
    expect(played.cursor).toEqual(cursor("d4 a1 g7", 3));
  });

  it("lines up to walk an added line from where it is", () => {
    const tree = addLine(moveTree(), [], moves("d4 a1 e4"));
    const added = addLineAt(tree, cursor("d4 a1 e4", 2), moves("g7 a2"));

    expect(lines(added.tree)).toEqual(["d4 a1 e4", "d4 a1 g7 a2"]);
    expect(added.cursor).toEqual(cursor("d4 a1 g7 a2", 2));
  });

  it("settles onto what is left after its branch is removed", () => {
    let tree = addLine(moveTree(), [], moves("d4 a1 e4"));
    tree = addLine(tree, moves("d4"), moves("b2 g7"));
    const inBranch = cursor("d4 b2 g7", 3);
    const pruned = removeBranch(tree, moves("d4 b2"));

    expect(settleCursor(pruned, inBranch)).toEqual(cursor("d4 a1 e4", 1));
    expect(settleCursor(tree, inBranch)).toBe(inBranch);
  });

  it("settles onto new moves added past the end of its line", () => {
    const tree = addLine(moveTree(), [], moves("d4 a1 e4"));

    expect(settleCursor(tree, cursor("d4 a1", 1))).toEqual(cursor("d4 a1 e4", 1));
  });
});
