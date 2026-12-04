/**
 * A tree of explored lines. Every position is reached by exactly one path of
 * moves from the empty board, so a position is named by that path. Each
 * position lists its next moves in order; the first is its main line.
 *
 * A recorded game can be locked into the tree: its moves stay the main line
 * and cannot be removed, so exploring a replay never changes the record.
 */

import { formatSquare, replay, type Game, type Square, type Variant } from "@poe2/rules";

import { sameSquare } from "../../board/board-model.ts";

/** The moves that reach a position, in notation, joined by commas. The start is "". */
export type PositionKey = string;

export interface MoveTree {
  /** Each position's next moves, main line first. Positions with none are absent. */
  readonly children: ReadonlyMap<PositionKey, readonly Square[]>;
  /** A recorded game that stays the main line and cannot be removed. */
  readonly locked: readonly Square[];
}

/** Where the board is: a full line through the tree, and how far along it. */
export interface TreeCursor {
  /** A path from the start to a position with no further moves. */
  readonly line: readonly Square[];
  /** How many moves of the line are on the board. */
  readonly ply: number;
}

const NO_MOVES: readonly Square[] = [];

export function positionKey(path: readonly Square[]): PositionKey {
  return path.map(formatSquare).join(",");
}

/** A tree holding only `locked`, the recorded game, if there is one. */
export function moveTree(locked: readonly Square[] = NO_MOVES): MoveTree {
  return addLine({ children: new Map(), locked: [...locked] }, NO_MOVES, locked);
}

export function nextMoves(tree: MoveTree, path: readonly Square[]): readonly Square[] {
  return tree.children.get(positionKey(path)) ?? NO_MOVES;
}

export function hasPath(tree: MoveTree, path: readonly Square[]): boolean {
  return path.every((move, index) =>
    nextMoves(tree, path.slice(0, index)).some((next) => sameSquare(next, move)),
  );
}

/** The main line onward from a position, first move after first move. */
export function mainContinuation(tree: MoveTree, path: readonly Square[]): Square[] {
  const continuation: Square[] = [];
  let next = nextMoves(tree, path)[0];
  while (next !== undefined) {
    continuation.push(next);
    next = nextMoves(tree, [...path, ...continuation])[0];
  }
  return continuation;
}

/** True when every move of `path` is the main move from the position before it. */
export function isMainLine(tree: MoveTree, path: readonly Square[]): boolean {
  return path.every((move, index) => {
    const first = nextMoves(tree, path.slice(0, index))[0];
    return first !== undefined && sameSquare(first, move);
  });
}

/** True for a position of the locked game, the start included. */
export function isLocked(tree: MoveTree, path: readonly Square[]): boolean {
  return (
    path.length <= tree.locked.length &&
    path.every((move, index) => {
      const recorded = tree.locked[index];
      return recorded !== undefined && sameSquare(recorded, move);
    })
  );
}

/** How many moves `path` shares with the locked game. */
export function lockedPly(tree: MoveTree, path: readonly Square[]): number {
  let ply = 0;
  while (ply < path.length && isLocked(tree, path.slice(0, ply + 1))) {
    ply += 1;
  }
  return ply;
}

/**
 * Adds `moves`, played from `from`, reusing any part already explored. A new
 * move goes after the moves already there, so it starts a branch rather than
 * replacing the main line. The caller has checked the moves are legal.
 */
export function addLine(
  tree: MoveTree,
  from: readonly Square[],
  moves: readonly Square[],
): MoveTree {
  let children: Map<PositionKey, readonly Square[]> | null = null;
  const path = [...from];
  for (const move of moves) {
    const key = positionKey(path);
    const existing = (children ?? tree.children).get(key) ?? NO_MOVES;
    if (!existing.some((next) => sameSquare(next, move))) {
      children ??= new Map(tree.children);
      children.set(key, [...existing, move]);
    }
    path.push(move);
  }
  return children === null ? tree : { children, locked: tree.locked };
}

/** Removes a move and everything explored after it. Game moves stay. */
export function removeBranch(tree: MoveTree, path: readonly Square[]): MoveTree {
  const move = path.at(-1);
  if (move === undefined || isLocked(tree, path) || !hasPath(tree, path)) {
    return tree;
  }
  const parentKey = positionKey(path.slice(0, -1));
  const key = positionKey(path);
  const children = new Map(tree.children);
  for (const position of tree.children.keys()) {
    if (position === key || position.startsWith(`${key},`)) {
      children.delete(position);
    }
  }
  const siblings = nextMoves(tree, path.slice(0, -1)).filter((next) => !sameSquare(next, move));
  if (siblings.length === 0) {
    children.delete(parentKey);
  } else {
    children.set(parentKey, siblings);
  }
  return { children, locked: tree.locked };
}

/**
 * Makes `path` the main line at every branch along it, except where that
 * would push a game move out of first place.
 */
export function promoteBranch(tree: MoveTree, path: readonly Square[]): MoveTree {
  if (!hasPath(tree, path)) {
    return tree;
  }
  let children: Map<PositionKey, readonly Square[]> | null = null;
  for (const [index, move] of path.entries()) {
    const parent = path.slice(0, index);
    const siblings = nextMoves(tree, parent);
    const first = siblings[0];
    if (first === undefined || sameSquare(first, move) || isLocked(tree, [...parent, first])) {
      continue;
    }
    children ??= new Map(tree.children);
    children.set(positionKey(parent), [
      move,
      ...siblings.filter((next) => !sameSquare(next, move)),
    ]);
  }
  return children === null ? tree : { children, locked: tree.locked };
}

/** True when promoting `path` would change the order of any branch. */
export function canPromote(tree: MoveTree, path: readonly Square[]): boolean {
  return promoteBranch(tree, path) !== tree;
}

/** Back to the locked game alone; for a tree with no game, back to the start. */
export function clearBranches(tree: MoveTree): MoveTree {
  return moveTree(tree.locked);
}

/** True when the tree holds anything beyond its locked game. */
export function hasBranches(tree: MoveTree): boolean {
  return leafLines(tree).some((line) => !isLocked(tree, line));
}

/**
 * Every path from the start to a position with no further moves, in tree
 * order. Adding them back in this order rebuilds the same tree.
 */
export function leafLines(tree: MoveTree): Square[][] {
  const lines: Square[][] = [];
  const visit = (path: Square[]): void => {
    const next = nextMoves(tree, path);
    if (next.length === 0) {
      if (path.length > 0) {
        lines.push(path);
      }
      return;
    }
    for (const move of next) {
      visit([...path, move]);
    }
  };
  visit([]);
  return lines;
}

/** The move before and after `path` among the moves from the same position. */
export function siblingPath(
  tree: MoveTree,
  path: readonly Square[],
  offset: -1 | 1,
): Square[] | null {
  const move = path.at(-1);
  if (move === undefined) {
    return null;
  }
  const parent = path.slice(0, -1);
  const siblings = nextMoves(tree, parent);
  const index = siblings.findIndex((next) => sameSquare(next, move));
  const sibling = siblings[index + offset];
  return index === -1 || sibling === undefined ? null : [...parent, sibling];
}

export function cursorPath(cursor: TreeCursor): Square[] {
  return cursor.line.slice(0, cursor.ply);
}

/**
 * The cursor for a position. If the current line already passes through it,
 * the line stays, so the moves ahead are still ahead; otherwise the line
 * follows the main line on from the position.
 */
export function cursorTo(tree: MoveTree, cursor: TreeCursor, path: readonly Square[]): TreeCursor {
  const onLine =
    path.length <= cursor.line.length &&
    path.every((move, index) => {
      const lineMove = cursor.line[index];
      return lineMove !== undefined && sameSquare(lineMove, move);
    });
  return onLine
    ? { line: cursor.line, ply: path.length }
    : { line: [...path, ...mainContinuation(tree, path)], ply: path.length };
}

/** Moves along the current line, clamped to its ends. */
export function seekCursor(cursor: TreeCursor, ply: number): TreeCursor {
  if (!Number.isFinite(ply)) {
    return cursor;
  }
  const clamped = Math.min(Math.max(Math.trunc(ply), 0), cursor.line.length);
  return clamped === cursor.ply ? cursor : { line: cursor.line, ply: clamped };
}

/**
 * Brings a cursor in line with a changed tree: it keeps the part of its line
 * the tree still has, continues it along the main line, and keeps its place
 * unless that was removed.
 */
export function settleCursor(tree: MoveTree, cursor: TreeCursor): TreeCursor {
  let kept = 0;
  while (kept < cursor.line.length) {
    const move = cursor.line[kept];
    if (
      move === undefined ||
      !nextMoves(tree, cursor.line.slice(0, kept)).some((next) => sameSquare(next, move))
    ) {
      break;
    }
    kept += 1;
  }
  const prefix = cursor.line.slice(0, kept);
  const line = [...prefix, ...mainContinuation(tree, prefix)];
  const ply = Math.min(cursor.ply, kept);
  return line.length === cursor.line.length && ply === cursor.ply && kept === cursor.line.length
    ? cursor
    : { line, ply };
}

export interface TreeAndCursor {
  readonly tree: MoveTree;
  readonly cursor: TreeCursor;
}

/**
 * Plays a move from the current position. A move already explored there is
 * reused; a new one starts a branch, and the old line stays in the tree.
 */
export function playAt(tree: MoveTree, cursor: TreeCursor, move: Square): TreeAndCursor {
  const path = cursorPath(cursor);
  const grown = addLine(tree, path, [move]);
  return { tree: grown, cursor: cursorTo(grown, cursor, [...path, move]) };
}

/**
 * Adds `moves` from the current position and lines the cursor up to walk
 * them: the line runs through them, and the cursor is still where it was.
 */
export function addLineAt(
  tree: MoveTree,
  cursor: TreeCursor,
  moves: readonly Square[],
): TreeAndCursor {
  const path = cursorPath(cursor);
  const grown = addLine(tree, path, moves);
  const through = cursorTo(grown, cursor, [...path, ...moves]);
  return { tree: grown, cursor: { line: through.line, ply: path.length } };
}

/** The game at a position in the tree; every path in a tree is legal on its board. */
export function gameAt(path: readonly Square[], variant: Variant): Game {
  const rebuilt = replay(path, variant);
  if (!rebuilt.ok) {
    throw new RangeError(`move ${String(rebuilt.index + 1)} of a tree line is ${rebuilt.error}`);
  }
  return rebuilt.game;
}
