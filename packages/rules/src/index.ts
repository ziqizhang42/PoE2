export {
  allSquares,
  BOARD_SIZE,
  boardSize,
  cellAt,
  CELL_COUNT,
  cellCount,
  createEmptyBoard,
  EMPTY,
  emptyCount,
  isBoardFull,
  isEmptySquare,
  isValidBoardSize,
  isValidSquare,
  MAX_BOARD_SIZE,
  MIN_BOARD_SIZE,
  opponent,
  pieceCount,
  PLAYER_ONE,
  PLAYER_TWO,
  squareFromIndex,
  squareIndex,
} from "./board.js";
export type { Board, Cell, Player, Square } from "./board.js";

export { formatSquare, MOVE_ERRORS, parseSquare, validateMove } from "./move.js";
export type { MoveError } from "./move.js";

export {
  isValidHandicap,
  leaderAfterHandicap,
  lineScore,
  marginHalfPoints,
  MAX_HANDICAP_HALF_POINTS,
  MIN_HANDICAP_HALF_POINTS,
  playerBreakdown,
  PLAYER_TWO_HANDICAP_HALF_POINTS,
  resultIfFull,
  scoreBoard,
  scoreBreakdown,
  scorePlayer,
} from "./score.js";
export type {
  GameResult,
  PlayerScore,
  Run,
  RunDirection,
  ScoreBreakdown,
  ScoreByPlayer,
} from "./score.js";

export {
  applyMove,
  createGame,
  gameResult,
  isGameOver,
  legalMoves,
  ply,
  replay,
  sideToMove,
} from "./game.js";
export type { Game, MoveResult, ReplayResult } from "./game.js";

export {
  canDraw,
  defaultHandicapHalfPoints,
  isStandardVariant,
  isValidVariant,
  STANDARD_VARIANT,
} from "./variant.js";
export type { Variant } from "./variant.js";
