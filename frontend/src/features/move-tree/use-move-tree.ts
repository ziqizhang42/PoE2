import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { replay, type Square, type Variant } from "@poe2/rules";

import { useClock, useMotionPreference } from "../../runtime/context.ts";
import type { MoveTreeStorage } from "./move-tree-storage.ts";
import {
  addLine,
  addLineAt,
  clearBranches,
  cursorPath,
  cursorTo,
  mainContinuation,
  moveTree,
  playAt,
  promoteBranch,
  removeBranch,
  seekCursor,
  settleCursor,
  siblingPath,
  type MoveTree,
  type TreeAndCursor,
  type TreeCursor,
} from "./move-tree.ts";

/** Time between the moves of a followed engine line: quick, but each one is seen. */
export const LINE_STEP_MS = 180;

const NO_MOVES: readonly Square[] = [];

export interface MoveTreeOptions {
  /** The board and handicap every line in the tree is played under. */
  readonly variant: Variant;
  /** A recorded game, kept as the main line; the board opens at its end. */
  readonly locked?: readonly Square[];
  /** Where explored lines are kept between visits, if anywhere. */
  readonly storage?: MoveTreeStorage | null;
  /** A position to open at instead, added to the tree if it is new. Must be legal. */
  readonly start?: readonly Square[] | null;
}

export interface MoveTreeControl {
  readonly tree: MoveTree;
  readonly cursor: TreeCursor;
  /** The moves on the board. */
  readonly path: readonly Square[];
  /** Goes to a position, adding it to the tree if it is new. Must be legal. */
  readonly goTo: (path: readonly Square[]) => void;
  /** Plays a legal move from the current position. */
  readonly play: (move: Square) => void;
  /** Moves along the current line. */
  readonly seek: (ply: number) => void;
  /** Goes to the move before or after the current one among its alternatives. */
  readonly switchBranch: (offset: -1 | 1) => void;
  /**
   * Adds a legal line from the current position through index `through` and
   * plays it out a move at a time.
   */
  readonly followLine: (moves: readonly Square[], through: number) => void;
  /** True while a followed line is still being played out. */
  readonly following: boolean;
  readonly remove: (path: readonly Square[]) => void;
  readonly promote: (path: readonly Square[]) => void;
  /** Removes every explored line, keeping only a recorded game. */
  readonly clear: () => void;
}

/** Owns an explored move tree and where the board is in it. */
export function useMoveTree({
  variant,
  locked = NO_MOVES,
  storage = null,
  start = null,
}: MoveTreeOptions): MoveTreeControl {
  const clock = useClock();
  const motion = useMotionPreference();
  const [initial] = useState(() => {
    const saved = storage?.read(locked) ?? moveTree(locked);
    const opening = start ?? locked;
    const tree = addLine(saved, [], opening);
    const cursor = { line: [...opening, ...mainContinuation(tree, opening)], ply: opening.length };
    return { saved, state: { tree, cursor } };
  });
  const [state, setState] = useState<TreeAndCursor>(initial.state);
  // Moves of a followed line still to be played out. Any other action stops it.
  const [steps, setSteps] = useState(0);
  const lastSaved = useRef(initial.saved);
  const { tree, cursor } = state;
  // Stable between renders that do not move the board, so effects keyed on it
  // (such as starting a search) run once per position.
  const path = useMemo(() => cursorPath(cursor), [cursor]);

  useEffect(() => {
    if (storage !== null && tree !== lastSaved.current) {
      lastSaved.current = tree;
      storage.write(tree);
    }
  }, [storage, tree]);

  // Each step re-runs this with the cursor it produced, so a step always moves
  // on from the current position. Cleanup cancels a pending step on any change.
  useEffect(() => {
    if (steps <= 0) {
      return undefined;
    }
    return clock.schedule(() => {
      setState((current) => ({
        tree: current.tree,
        cursor: seekCursor(current.cursor, current.cursor.ply + 1),
      }));
      setSteps((remaining) => remaining - 1);
    }, LINE_STEP_MS);
  }, [clock, cursor, steps]);

  const update = useCallback((change: (current: TreeAndCursor) => TreeAndCursor) => {
    setSteps(0);
    setState(change);
  }, []);

  const goTo = useCallback(
    (path: readonly Square[]) => {
      update((current) => {
        const grown = addLine(current.tree, [], path);
        return { tree: grown, cursor: cursorTo(grown, current.cursor, path) };
      });
    },
    [update],
  );

  const play = useCallback(
    (move: Square) => {
      update((current) => playAt(current.tree, current.cursor, move));
    },
    [update],
  );

  const seek = useCallback(
    (ply: number) => {
      update((current) => ({ tree: current.tree, cursor: seekCursor(current.cursor, ply) }));
    },
    [update],
  );

  const switchBranch = useCallback(
    (offset: -1 | 1) => {
      update((current) => {
        const sibling = siblingPath(current.tree, cursorPath(current.cursor), offset);
        return sibling === null
          ? current
          : { tree: current.tree, cursor: cursorTo(current.tree, current.cursor, sibling) };
      });
    },
    [update],
  );

  const followLine = useCallback(
    (moves: readonly Square[], through: number) => {
      const count = Math.min(Math.max(Math.trunc(through) + 1, 1), moves.length);
      const line = moves.slice(0, count);
      // A report can briefly outlive the position it was searched from.
      if (count === 0 || !replay([...path, ...line], variant).ok) {
        return;
      }
      const added = addLineAt(tree, cursor, line);
      const target = added.cursor.ply + count;
      if (motion.prefersReducedMotion()) {
        setSteps(0);
        setState({ tree: added.tree, cursor: seekCursor(added.cursor, target) });
        return;
      }
      // The first move lands at once, so the click is answered immediately.
      setState({ tree: added.tree, cursor: seekCursor(added.cursor, added.cursor.ply + 1) });
      setSteps(count - 1);
    },
    [cursor, motion, path, tree, variant],
  );

  const remove = useCallback(
    (path: readonly Square[]) => {
      update((current) => {
        const pruned = removeBranch(current.tree, path);
        return pruned === current.tree
          ? current
          : { tree: pruned, cursor: settleCursor(pruned, current.cursor) };
      });
    },
    [update],
  );

  const promote = useCallback(
    (path: readonly Square[]) => {
      update((current) => {
        const promoted = promoteBranch(current.tree, path);
        return promoted === current.tree ? current : { tree: promoted, cursor: current.cursor };
      });
    },
    [update],
  );

  const clear = useCallback(() => {
    update((current) => {
      const cleared = clearBranches(current.tree);
      return { tree: cleared, cursor: settleCursor(cleared, current.cursor) };
    });
  }, [update]);

  return {
    tree,
    cursor,
    path,
    goTo,
    play,
    seek,
    switchBranch,
    followLine,
    following: steps > 0,
    remove,
    promote,
    clear,
  };
}
