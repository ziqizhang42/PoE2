/** The standard (rated) board's size. Other games carry their own in their variant. */
export const BOARD_SIZE = 7;
/** Squares on the standard board. */
export const CELL_COUNT: number = BOARD_SIZE * BOARD_SIZE;

export const MIN_BOARD_SIZE = 3;
/** Files run a..k, so `k11` is the far corner of the largest board. */
export const MAX_BOARD_SIZE = 11;

/** An empty cell, or a cell owned by one of the two players. */
export type Cell = 0 | 1 | 2;

/** A player, numbered to match the digit their pieces show. */
export type Player = 1 | 2;

export const EMPTY = 0;
export const PLAYER_ONE = 1;
export const PLAYER_TWO = 2;

export interface Square {
  readonly row: number;
  readonly col: number;
}

/**
 * Flat row-major cells; row 0 is rank 1 and column 0 is file a. A board of
 * size n has n × n cells, so its size is read from its length.
 */
export type Board = readonly Cell[];

export function opponent(player: Player): Player {
  return player === PLAYER_ONE ? PLAYER_TWO : PLAYER_ONE;
}

/** Odd sizes only, so every board has a centre square. */
export function isValidBoardSize(size: number): boolean {
  return (
    Number.isInteger(size) && size >= MIN_BOARD_SIZE && size <= MAX_BOARD_SIZE && size % 2 === 1
  );
}

export function cellCount(size: number): number {
  return size * size;
}

/** The size of `board`, from its length. Throws for a length no valid board has. */
export function boardSize(board: Board): number {
  const size = sideOf(board);
  if (cellCount(size) !== board.length || !isValidBoardSize(size)) {
    throw new RangeError(`a board of ${String(board.length)} cells has no valid size`);
  }
  return size;
}

/** The side length of a board known to be square; no validation, for hot paths. */
export function sideOf(board: Board): number {
  return Math.round(Math.sqrt(board.length));
}

export function isValidSquare(square: Square, size: number = BOARD_SIZE): boolean {
  return (
    Number.isInteger(square.row) &&
    Number.isInteger(square.col) &&
    square.row >= 0 &&
    square.row < size &&
    square.col >= 0 &&
    square.col < size
  );
}

export function squareIndex(square: Square, size: number = BOARD_SIZE): number {
  if (!isValidSquare(square, size)) {
    throw new RangeError(`square must be inside the ${String(size)}x${String(size)} board`);
  }
  return square.row * size + square.col;
}

export function squareFromIndex(index: number, size: number = BOARD_SIZE): Square {
  if (!Number.isInteger(index) || index < 0 || index >= cellCount(size)) {
    throw new RangeError(`index must be an integer from 0 through ${String(cellCount(size) - 1)}`);
  }
  return { row: Math.floor(index / size), col: index % size };
}

/** Every square in row-major order, the order the board array itself uses. */
export function allSquares(size: number = BOARD_SIZE): readonly Square[] {
  const squares: Square[] = [];
  for (let index = 0; index < cellCount(size); index += 1) {
    squares.push(squareFromIndex(index, size));
  }
  return squares;
}

export function createEmptyBoard(size: number = BOARD_SIZE): Board {
  if (!isValidBoardSize(size)) {
    throw new RangeError(
      `board size must be odd, from ${String(MIN_BOARD_SIZE)} through ${String(MAX_BOARD_SIZE)}`,
    );
  }
  return Array.from<Cell>({ length: cellCount(size) }).fill(EMPTY);
}

/** Out-of-bounds squares read as empty, matching the engine's `cell_at`. */
export function cellAt(board: Board, square: Square): Cell {
  const size = sideOf(board);
  if (!isValidSquare(square, size)) {
    return EMPTY;
  }
  return board[square.row * size + square.col] ?? EMPTY;
}

/** Out-of-bounds squares are not empty; nothing can be placed there. */
export function isEmptySquare(board: Board, square: Square): boolean {
  return isValidSquare(square, sideOf(board)) && cellAt(board, square) === EMPTY;
}

export function pieceCount(board: Board): number {
  return board.reduce<number>((count, cell) => (cell === EMPTY ? count : count + 1), 0);
}

export function emptyCount(board: Board): number {
  return board.length - pieceCount(board);
}

export function isBoardFull(board: Board): boolean {
  return pieceCount(board) === board.length;
}

/** Raw placement primitive; game transitions should use `applyMove`. */
export function placePiece(board: Board, player: Player, square: Square): Board {
  const index = squareIndex(square, sideOf(board));
  if (board[index] !== EMPTY) {
    throw new RangeError("square is already occupied");
  }

  const next = board.slice();
  next[index] = player;
  return next;
}
