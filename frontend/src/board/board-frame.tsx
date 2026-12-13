import type { ReactNode } from "react";

import { formatSquare } from "@poe2/rules";

import { filesOf, gridColumns, gridRows, ranksOf } from "./board-model.ts";

/**
 * How wide a board to play on grows: across its whole column, on every size,
 * but only as tall as the window below the top bar, so all of it shows at once
 * when scrolled to, and never held under 560px, however short the window.
 */
export const PLAYING_BOARD_WIDTH = "max-w-[max(560px,calc(100dvh_-_7rem))]";

type BoardFrameProps = {
  /** Squares along each side. */
  size: number;
  labelled: boolean;
  sizeClass: string;
  children: ReactNode;
  overlay: ReactNode;
};

/** Role-neutral board geometry shared by interactive and decorative boards. */
export function BoardFrame({ size, labelled, sizeClass, children, overlay }: BoardFrameProps) {
  return (
    <div
      className={`mx-auto grid w-full gap-1.5 ${sizeClass} ${
        labelled
          ? "grid-cols-[1.25rem_minmax(0,1fr)] grid-rows-[minmax(0,1fr)_1.125rem]"
          : "grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)]"
      }`}
    >
      {labelled ? (
        <div className="grid" style={gridRows(size)} aria-hidden="true">
          {ranksOf(size).map((rank) => (
            <div key={rank} className="num flex items-center justify-center text-xs text-ink-3">
              {rank + 1}
            </div>
          ))}
        </div>
      ) : null}

      <div
        className={`relative aspect-square min-w-0 rounded-lg bg-sunken p-[5px] ${
          labelled ? "col-start-2" : ""
        }`}
      >
        {children}
        {overlay}
      </div>

      {labelled ? (
        <>
          <div />
          <div className="col-start-2 grid" style={gridColumns(size)} aria-hidden="true">
            {filesOf(size).map((col) => (
              <div key={col} className="num flex items-center justify-center text-xs text-ink-3">
                {formatSquare({ row: 0, col }).slice(0, 1)}
              </div>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
