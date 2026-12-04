/**
 * Lays a move tree out for reading: the main line in numbered turns, and each
 * branch as a line of its own under the move it is an alternative to.
 * Branches within a branch follow inline, in parentheses.
 */

import type { Square } from "@poe2/rules";

import { mainContinuation, nextMoves, type MoveTree } from "./move-tree.ts";

export interface TreeMove {
  /** The moves that reach the position after this move; this move is the last. */
  readonly path: readonly Square[];
  /** 1 for the first move of the game. */
  readonly ply: number;
}

/** A main-line turn. "gap" stands in for a move shown on another row. */
export interface TurnRow {
  readonly kind: "turn";
  readonly turn: number;
  readonly first: TreeMove | "gap";
  readonly second: TreeMove | "gap" | null;
}

export interface BranchRow {
  readonly kind: "branches";
  /** One line per alternative, in the tree's order. */
  readonly lines: readonly (readonly InlineItem[])[];
}

export type TreeRow = TurnRow | BranchRow;

export type InlineItem =
  | {
      readonly kind: "move";
      readonly move: TreeMove;
      /** "3." before Player 1's moves, "3…" before Player 2's where needed. */
      readonly number: string | null;
    }
  | { readonly kind: "branch"; readonly items: readonly InlineItem[] };

export function turnOf(ply: number): number {
  return Math.ceil(ply / 2);
}

export function moveTreeRows(tree: MoveTree): TreeRow[] {
  const main = mainContinuation(tree, []);
  const rows: TreeRow[] = [];
  let pending: { turn: number; first: TreeMove | "gap" } | null = null;

  for (const [index, move] of main.entries()) {
    const parent = main.slice(0, index);
    const ply = index + 1;
    const turn = turnOf(ply);
    const treeMove: TreeMove = { path: [...parent, move], ply };
    const alternatives = nextMoves(tree, parent).slice(1);
    const branches: BranchRow | null =
      alternatives.length === 0
        ? null
        : {
            kind: "branches",
            lines: alternatives.map((alternative) => lineItems(tree, [...parent, alternative])),
          };

    if (ply % 2 === 1) {
      if (branches === null) {
        pending = { turn, first: treeMove };
      } else {
        // Player 1's alternatives split the turn: the reply resumes after them.
        rows.push({ kind: "turn", turn, first: treeMove, second: "gap" }, branches);
        pending = { turn, first: "gap" };
      }
    } else {
      rows.push({ kind: "turn", turn, first: pending?.first ?? "gap", second: treeMove });
      pending = null;
      if (branches !== null) {
        rows.push(branches);
      }
    }
  }

  if (pending !== null && pending.first !== "gap") {
    rows.push({ kind: "turn", turn: pending.turn, first: pending.first, second: null });
  }
  return rows;
}

/** A branch from its first move, `start`'s last, along its own main line. */
function lineItems(tree: MoveTree, start: readonly Square[]): InlineItem[] {
  const items: InlineItem[] = [];
  let path = start;
  let numbered = true;

  for (;;) {
    const ply = path.length;
    const playerOne = ply % 2 === 1;
    items.push({
      kind: "move",
      move: { path, ply },
      number: playerOne ? `${String(turnOf(ply))}.` : numbered ? `${String(turnOf(ply))}…` : null,
    });
    numbered = false;

    if (path !== start) {
      const parent = path.slice(0, -1);
      for (const alternative of nextMoves(tree, parent).slice(1)) {
        items.push({ kind: "branch", items: lineItems(tree, [...parent, alternative]) });
        numbered = true;
      }
    }

    const next = nextMoves(tree, path)[0];
    if (next === undefined) {
      return items;
    }
    path = [...path, next];
  }
}
