import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { formatSquare, type Square } from "@poe2/rules";

import { Button } from "../../ui/button.tsx";
import { CARD, NOTE } from "../../ui/classes.ts";
import {
  canPromote,
  hasBranches,
  isLocked,
  leafLines,
  nextMoves,
  positionKey,
  type MoveTree,
} from "./move-tree.ts";
import { moveTreeRows, type InlineItem, type TreeMove } from "./move-tree-view.ts";

export function MoveTreeCard({
  tree,
  path,
  onGoTo,
  onRemove,
  onPromote,
  onClear,
  emptyMessage,
  clearPrompt,
}: {
  readonly tree: MoveTree;
  /** The moves on the board. */
  readonly path: readonly Square[];
  readonly onGoTo: (path: readonly Square[]) => void;
  readonly onRemove: (path: readonly Square[]) => void;
  readonly onPromote: (path: readonly Square[]) => void;
  readonly onClear: () => void;
  readonly emptyMessage: string;
  /** Asked before Clear removes anything. */
  readonly clearPrompt: string;
}) {
  const rows = useMemo(() => moveTreeRows(tree), [tree]);
  const lineCount = useMemo(() => leafLines(tree).length, [tree]);
  const current = positionKey(path);
  // The move a Tab lands on: the current one, or the first at the start.
  const firstMove = nextMoves(tree, [])[0];
  const focusKey =
    path.length > 0 ? current : firstMove === undefined ? null : positionKey([firstMove]);
  const list = useRef<HTMLDivElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const branched = hasBranches(tree);
  const removable = path.length > 0 && !isLocked(tree, path);

  // Keep the current move in view inside the list, without scrolling the page,
  // and carry keyboard focus along when it was on the previous current move.
  useEffect(() => {
    const container = list.current;
    const move = container?.querySelector<HTMLElement>('[aria-current="true"]');
    if (container === null || move === null || move === undefined) {
      return;
    }
    const box = container.getBoundingClientRect();
    const item = move.getBoundingClientRect();
    if (item.top < box.top) {
      container.scrollTop -= box.top - item.top + 8;
    } else if (item.bottom > box.bottom) {
      container.scrollTop += item.bottom - box.bottom + 8;
    }
    if (container.contains(document.activeElement) && document.activeElement !== move) {
      move.focus();
    }
  }, [current]);

  // Asking first takes focus to the safe answer, so a second Enter keeps the tree.
  useEffect(() => {
    if (confirmingClear) {
      keep.current?.focus();
    }
  }, [confirmingClear]);

  const moveButton = (move: TreeMove): ReactNode => {
    const key = positionKey(move.path);
    const playerOne = move.ply % 2 === 1;
    const selected = key === current;
    const square = move.path.at(-1);
    if (square === undefined) {
      return null;
    }
    return (
      <button
        key={key}
        type="button"
        tabIndex={key === focusKey ? 0 : -1}
        aria-current={selected ? "true" : undefined}
        aria-label={`${formatSquare(square)}, move ${String(move.ply)}, Player ${playerOne ? "1" : "2"}`}
        onClick={() => {
          onGoTo(move.path);
        }}
        className={`num cursor-pointer rounded-sm px-1 py-0.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-pen-1 ${
          playerOne ? "text-pen-1-text" : "text-pen-2-text"
        } ${
          selected
            ? `font-semibold ${playerOne ? "bg-pen-1-soft" : "bg-pen-2-soft"} shadow-[inset_0_0_0_1px_currentColor]`
            : "hover:bg-sunken"
        }`}
      >
        {formatSquare(square)}
      </button>
    );
  };

  const inline = (items: readonly InlineItem[]): ReactNode =>
    items.map((item) =>
      item.kind === "move" ? (
        <Fragment key={positionKey(item.move.path)}>
          {item.number === null ? null : (
            <span aria-hidden="true" className="num pl-0.5 text-xs text-ink-3">
              {item.number}
            </span>
          )}
          {moveButton(item.move)}
        </Fragment>
      ) : (
        <span key={`(${positionKey(firstPath(item.items))}`} className="mx-0.5 text-ink-3">
          ({inline(item.items)})
        </span>
      ),
    );

  return (
    <section className={CARD} aria-labelledby="move-tree-title">
      <h2
        id="move-tree-title"
        className="mb-3 flex items-baseline gap-2 font-display text-sm font-semibold text-ink"
      >
        Move tree
        {lineCount > 1 ? (
          <span className="num font-normal text-ink-3">{lineCount} lines</span>
        ) : null}
      </h2>

      {rows.length === 0 ? (
        <p className={NOTE}>{emptyMessage}</p>
      ) : (
        <div
          ref={list}
          role="group"
          aria-label="Explored moves"
          className="thin-scroll relative max-h-80 overflow-y-auto rounded-md border border-line bg-sunken/40 p-1.5 text-sm"
        >
          {rows.map((row) =>
            row.kind === "turn" ? (
              <div
                key={`turn-${String(row.turn)}-${row.first === "gap" ? "b" : "a"}`}
                className="grid grid-cols-[2rem_minmax(0,1fr)_minmax(0,1fr)] items-center gap-x-1"
              >
                <span className="num pl-1 text-xs text-ink-3">{row.turn}</span>
                <span>{row.first === "gap" ? <Gap /> : moveButton(row.first)}</span>
                <span>
                  {row.second === null ? null : row.second === "gap" ? (
                    <Gap />
                  ) : (
                    moveButton(row.second)
                  )}
                </span>
              </div>
            ) : (
              <div
                key={`branches-${positionKey(firstPath(row.lines[0] ?? []))}`}
                className="my-1 ml-8 space-y-0.5 border-l-2 border-line pl-2 text-[13px] leading-relaxed"
              >
                {row.lines.map((line) => (
                  <p
                    key={positionKey(firstPath(line))}
                    className="flex flex-wrap items-baseline gap-x-0.5 gap-y-0.5"
                  >
                    {inline(line)}
                  </p>
                ))}
              </div>
            ),
          )}
        </div>
      )}

      {confirmingClear ? (
        <div
          role="group"
          aria-label="Clear the move tree"
          className="mt-3 flex flex-wrap items-center gap-2 rounded-md border border-line bg-sunken px-3 py-2"
        >
          <p className="mr-auto text-xs text-ink-2">{clearPrompt}</p>
          <Button
            size="sm"
            variant="danger"
            onClick={() => {
              setConfirmingClear(false);
              onClear();
            }}
          >
            Clear
          </Button>
          <Button
            ref={keep}
            size="sm"
            variant="quiet"
            onClick={() => {
              setConfirmingClear(false);
            }}
          >
            Keep
          </Button>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="quiet"
            disabled={!canPromote(tree, path)}
            onClick={() => {
              onPromote(path);
            }}
          >
            Make main line
          </Button>
          <Button
            size="sm"
            variant="quiet"
            disabled={!removable}
            onClick={() => {
              onRemove(path);
            }}
          >
            Delete from here
          </Button>
          <Button
            size="sm"
            variant="quiet"
            className="ml-auto"
            disabled={!branched}
            onClick={() => {
              setConfirmingClear(true);
            }}
          >
            Clear
          </Button>
        </div>
      )}
    </section>
  );
}

function Gap() {
  return (
    <span aria-hidden="true" className="px-1 text-ink-3">
      …
    </span>
  );
}

function firstPath(items: readonly InlineItem[]): readonly Square[] {
  const first = items[0];
  return first === undefined
    ? []
    : first.kind === "move"
      ? first.move.path
      : firstPath(first.items);
}
