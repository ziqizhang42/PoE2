import type { CSSProperties } from "react";

import {
  applyMove,
  boardSize,
  cellAt,
  EMPTY,
  formatSquare,
  legalMoves,
  playerBreakdown,
  sideToMove,
  squareIndex,
  STANDARD_BASE,
  STANDARD_VARIANT,
  type BaseId,
  type Board,
  type Game,
  type Player,
  type Run,
  type Square,
} from "@poe2/rules";

/** Rows from the top of the drawn board down: the highest rank first. */
export function ranksOf(size: number): readonly number[] {
  return Array.from({ length: size }, (_unused, index) => size - 1 - index);
}

/** Columns from left to right: file a first. */
export function filesOf(size: number): readonly number[] {
  return Array.from({ length: size }, (_unused, index) => index);
}

/** The middle square, where focus starts on an empty board. */
export function centreSquare(size: number): Square {
  const middle = (size - 1) / 2;
  return { row: middle, col: middle };
}

/** Equal rows for a grid of squares; a stylesheet class exists only for fixed counts. */
export function gridRows(size: number): CSSProperties {
  return { gridTemplateRows: `repeat(${String(size)}, minmax(0, 1fr))` };
}

export function gridColumns(size: number): CSSProperties {
  return { gridTemplateColumns: `repeat(${String(size)}, minmax(0, 1fr))` };
}

/**
 * Each square is this many viewBox units wide on every size of board, so
 * strokes and labels drawn in those units keep their size relative to a square.
 */
export const CELL_SPAN = 100;

export function boardViewBox(size: number): string {
  const span = size * CELL_SPAN;
  return `0 0 ${String(span)} ${String(span)}`;
}

export interface BandGeometry {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

export function squareCentre(
  square: Square,
  size: number,
): { readonly x: number; readonly y: number } {
  return {
    x: square.col * CELL_SPAN + CELL_SPAN / 2,
    y: (size - 1 - square.row) * CELL_SPAN + CELL_SPAN / 2,
  };
}

/** Run squares are ordered and collinear, so endpoints define the band. */
export function runBand(run: Run, size: number): BandGeometry {
  const first = run.squares.at(0);
  const last = run.squares.at(-1);

  if (first === undefined || last === undefined) {
    throw new RangeError("a run always holds at least two squares");
  }

  const start = squareCentre(first, size);
  const end = squareCentre(last, size);
  return { x1: start.x, y1: start.y, x2: end.x, y2: end.y };
}

export function runKey(run: Run): string {
  const first = run.squares.at(0);
  return `${run.player}-${run.direction}-${first === undefined ? "" : formatSquare(first)}`;
}

export interface RunMark {
  readonly key: string;
  readonly x: number;
  readonly y: number;
  readonly value: number;
}

/** Label only a few long runs to avoid clutter on dense boards. */
export const MARK_LIMIT = 3;
/** Four pieces: worth 8 under the standard base, whatever they are worth under another. */
export const MARK_MIN_LENGTH = 4;

export function topRunMarks(runs: readonly Run[], size: number): readonly RunMark[] {
  return [...runs]
    .filter((run) => run.length >= MARK_MIN_LENGTH)
    .sort((a, b) => b.value - a.value)
    .slice(0, MARK_LIMIT)
    .map((run) => runMark(run, runKey(run), size));
}

/** Places a value between counters, shifting odd-length runs off their midpoint. */
export function runMark(run: Run, key: string, size: number): RunMark {
  const band = runBand(run, size);
  const span = Math.hypot(band.x2 - band.x1, band.y2 - band.y1);
  const unitX = span === 0 ? 0 : (band.x2 - band.x1) / span;
  const unitY = span === 0 ? 0 : (band.y2 - band.y1) / span;
  const slide = run.length % 2 === 0 ? 0 : CELL_SPAN / 2;

  return {
    key,
    x: (band.x1 + band.x2) / 2 + unitX * slide,
    y: (band.y1 + band.y2) / 2 + unitY * slide,
    value: run.value,
  };
}

export interface BoardRuns {
  readonly runs: readonly Run[];
  readonly singletons: ReadonlySet<number>;
}

export function boardRuns(board: Board, base: BaseId = STANDARD_BASE): BoardRuns {
  const one = playerBreakdown(board, 1, base);
  const two = playerBreakdown(board, 2, base);
  const singletons = new Set<number>();
  const size = boardSize(board);

  for (const square of [...one.singletons, ...two.singletons]) {
    singletons.add(squareIndex(square, size));
  }

  return { runs: [...one.runs, ...two.runs], singletons };
}

/** Score gain for each legal move, keyed by board index. */
export function gainsForSideToMove(
  board: Board,
  moves: readonly Square[],
  base: BaseId = STANDARD_BASE,
): ReadonlyMap<number, number> {
  // Gains are raw points, so the handicap plays no part in them.
  const game: Game = {
    variant: { ...STANDARD_VARIANT, boardSize: boardSize(board) },
    board,
    moves,
  };
  const player = sideToMove(game);
  const before = playerBreakdown(board, player, base).total;
  const gains = new Map<number, number>();

  for (const square of legalMoves(game)) {
    const result = applyMove(game, square);
    if (result.accepted) {
      gains.set(
        squareIndex(square, game.variant.boardSize),
        playerBreakdown(result.game.board, player, base).total - before,
      );
    }
  }

  return gains;
}

export function isEmptyCell(board: Board, square: Square): boolean {
  return cellAt(board, square) === EMPTY;
}

export function pieceAt(board: Board, square: Square): Player | null {
  const cell = cellAt(board, square);
  return cell === EMPTY ? null : cell;
}

export function sameSquare(a: Square, b: Square): boolean {
  return a.row === b.row && a.col === b.col;
}

/**
 * How wide a board to play on grows: up to 560px, or, as a large board, across
 * its whole column, on every size, but only as tall as the window below the
 * top bar, so all of it shows at once when scrolled to, and never held under
 * 560px, however short the window.
 */
export function playingBoardWidth(large: boolean): string {
  return large ? "max-w-[max(560px,calc(100dvh_-_7rem))]" : "max-w-[560px]";
}
