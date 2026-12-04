/** Hover preview of the board an engine line reaches, floating beside the hovered move. */

import { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";

import { boardSize, formatSquare, squareIndex } from "@poe2/rules";

import { BoardFrame } from "../../board/board-frame.tsx";
import {
  filesOf,
  gridColumns,
  gridRows,
  pieceAt,
  ranksOf,
  sameSquare,
} from "../../board/board-model.ts";
import { formatHalfPoints } from "../../board/half-points.ts";
import { RunBands } from "../../board/run-bands.tsx";
import { placePopover, type LinePreviewPosition } from "./line-preview-model.ts";

export function LinePreview({
  anchor,
  position,
}: {
  /** The hovered move in the line, which the preview points at. */
  readonly anchor: HTMLElement;
  readonly position: LinePreviewPosition;
}) {
  const popover = useRef<HTMLDivElement>(null);

  // Measure after layout and place by writing styles directly, so the first
  // paint is already in position and no render is spent on coordinates.
  useLayoutEffect(() => {
    const element = popover.current;
    if (element === null) {
      return;
    }
    if (!anchor.isConnected) {
      element.style.visibility = "hidden";
      return;
    }
    const box = element.getBoundingClientRect();
    const placement = placePopover(
      anchor.getBoundingClientRect(),
      { width: box.width, height: box.height },
      { width: window.innerWidth, height: window.innerHeight },
    );
    element.style.top = `${String(placement.top)}px`;
    element.style.left = `${String(placement.left)}px`;
    element.style.setProperty("--arrow-left", `${String(placement.arrowLeft)}px`);
    element.dataset["side"] = placement.side;
    element.style.visibility = "visible";
  }, [anchor, position]);

  const { frame, lineMoves } = position;
  const margin = frame.lead.marginHalfPoints;

  return createPortal(
    <div
      ref={popover}
      aria-hidden="true"
      data-testid="line-preview"
      className="group pointer-events-none invisible fixed top-0 left-0 z-50 rounded-lg border border-line bg-surface p-2.5 shadow-lift"
    >
      <div className="w-44">
        <PreviewBoard position={position} />
        <p className="num mt-2 flex flex-wrap gap-x-1.5 text-xs leading-relaxed">
          {lineMoves.map((move, index) => (
            <span
              key={`${String(index)}-${formatSquare(move)}`}
              className={`${pieceAt(frame.board, move) === 1 ? "text-pen-1-text" : "text-pen-2-text"} ${
                index === lineMoves.length - 1 ? "font-semibold" : ""
              }`}
            >
              {formatSquare(move)}
            </span>
          ))}
        </p>
        <p className="text-xs text-ink-3">
          {frame.lead.leader === null
            ? "Level"
            : `Player ${String(frame.lead.leader)} ahead by ${formatHalfPoints(margin)}`}
        </p>
      </div>
      <span className="absolute left-[calc(var(--arrow-left)-5px)] size-2.5 rotate-45 border-line bg-surface group-data-[side=above]:-bottom-[5.5px] group-data-[side=above]:border-r group-data-[side=above]:border-b group-data-[side=below]:-top-[5.5px] group-data-[side=below]:border-t group-data-[side=below]:border-l" />
    </div>,
    document.body,
  );
}

function PreviewBoard({ position }: { readonly position: LinePreviewPosition }) {
  const { frame, lineMoves } = position;
  const size = boardSize(frame.board);
  const order = new Map(lineMoves.map((square, index) => [squareIndex(square, size), index + 1]));
  const hovered = lineMoves.at(-1);

  return (
    <BoardFrame
      size={size}
      labelled={false}
      sizeClass=""
      overlay={<RunBands runs={frame.runs.runs} size={size} />}
    >
      <div className="absolute inset-[5px] grid" style={gridRows(size)}>
        {ranksOf(size).map((row) => (
          <div key={row} className="grid" style={gridColumns(size)}>
            {filesOf(size).map((col) => {
              const square = { row, col };
              const piece = pieceAt(frame.board, square);
              const step = order.get(squareIndex(square, size));
              const isHovered = hovered !== undefined && sameSquare(hovered, square);

              return (
                <div
                  key={formatSquare(square)}
                  className="relative flex min-h-0 min-w-0 items-center justify-center"
                >
                  <span
                    className={`absolute inset-px rounded-[3px] ${piece === null ? "bg-tile" : "bg-tile-hi"}`}
                  />
                  {piece === null ? null : (
                    <span
                      className={`num relative z-3 flex aspect-square w-[70%] items-center justify-center rounded-full text-[9px] leading-none font-bold text-surface ${
                        piece === 1 ? "bg-pen-1" : "bg-pen-2"
                      }`}
                    >
                      {step ?? null}
                      {isHovered ? (
                        <span className="absolute -inset-[3px] rounded-full border-[1.5px] border-ink" />
                      ) : null}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </BoardFrame>
  );
}
