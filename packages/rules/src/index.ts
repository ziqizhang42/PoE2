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
  BASE_CONSTANTS,
  BASE_DECIMALS,
  baseInfo,
  baseValue,
  formatBase,
  isStandardBase,
  isValidBase,
  lineValue,
  MAX_BASE,
  MIN_BASE,
  parseBase,
  signAtBase,
  STANDARD_BASE,
} from "./base.js";
export type { BaseConstant, BaseId, BaseInfo } from "./base.js";

export {
  exactLeader,
  isValidHandicap,
  leaderAfterHandicap,
  leadOf,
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
  Lead,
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
  normalizeVariant,
  sameVariant,
  STANDARD_VARIANT,
  variantBase,
} from "./variant.js";
export type { Variant } from "./variant.js";
