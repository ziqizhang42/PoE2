import {
  isBoardFull,
  MAX_BOARD_SIZE,
  PLAYER_ONE,
  PLAYER_TWO,
  sideOf,
  squareFromIndex,
} from "./board.js";
import type { Board, Player, Square } from "./board.js";

/** A line can be no longer than the board is wide. */
export function lineScore(length: number): number {
  if (!Number.isInteger(length) || length < 1 || length > MAX_BOARD_SIZE) {
    throw new RangeError(`length must be an integer from 1 through ${String(MAX_BOARD_SIZE)}`);
  }
  return 2 ** (length - 1);
}

/** Player 2's handicap in the standard game, in half-points. 11 half-points is 5.5 points. */
export const PLAYER_TWO_HANDICAP_HALF_POINTS = 11;

export const MIN_HANDICAP_HALF_POINTS = 0;
/** 20 points. */
export const MAX_HANDICAP_HALF_POINTS = 40;

/** Whole and half points from none up to 20. */
export function isValidHandicap(halfPoints: number): boolean {
  return (
    Number.isInteger(halfPoints) &&
    halfPoints >= MIN_HANDICAP_HALF_POINTS &&
    halfPoints <= MAX_HANDICAP_HALF_POINTS
  );
}

/**
 * The four axes runs are scanned along. Row 0 is rank 1, so an increasing row
 * moves up the board: `{ 1, 1 }` reads as `/` and `{ 1, -1 }` as `\`.
 */
export type RunDirection = "horizontal" | "vertical" | "diagonal-up-right" | "diagonal-up-left";

interface DirectionStep {
  readonly direction: RunDirection;
  readonly rowDelta: number;
  readonly colDelta: number;
}

const DIRECTION_STEPS: readonly DirectionStep[] = [
  { direction: "horizontal", rowDelta: 0, colDelta: 1 },
  { direction: "vertical", rowDelta: 1, colDelta: 0 },
  { direction: "diagonal-up-right", rowDelta: 1, colDelta: 1 },
  { direction: "diagonal-up-left", rowDelta: 1, colDelta: -1 },
];

/** One maximal contiguous run of at least two pieces. */
export interface Run {
  readonly player: Player;
  readonly direction: RunDirection;
  /** Members in scan order, from the end of the run the scan started at. */
  readonly squares: readonly Square[];
  readonly length: number;
  readonly value: number;
}

/** A player's score with the runs and singletons that produced it. */
export interface PlayerScore {
  readonly total: number;
  readonly runTotal: number;
  readonly singletonTotal: number;
  readonly runs: readonly Run[];
  /** Pieces in no run of length >= 2 in any direction, each worth one point. */
  readonly singletons: readonly Square[];
}

export interface ScoreByPlayer {
  readonly playerOne: number;
  readonly playerTwo: number;
}

export interface ScoreBreakdown {
  readonly playerOne: PlayerScore;
  readonly playerTwo: PlayerScore;
}

export interface GameResult {
  /** Raw board scores, before the handicap. Always integers. */
  readonly scores: ScoreByPlayer;
  /** `null` for a draw, which only a whole-point handicap allows. */
  readonly winner: Player | null;
  /** Player 1's lead in half-points after the handicap; 0 is a draw. */
  readonly marginHalfPoints: number;
}

/**
 * Every maximal run of `player` with length >= 2, across all four directions.
 *
 * A square only starts a run when the previous square along that direction is
 * not the same player, so each maximal run is emitted exactly once and no run
 * is ever a subset of another in the same direction.
 */
function findRuns(board: Board, player: Player): readonly Run[] {
  const size = sideOf(board);
  // Off-board squares read as empty, so a scan stops at the edge.
  const owns = ({ row, col }: Square): boolean =>
    row >= 0 && row < size && col >= 0 && col < size && board[row * size + col] === player;
  const runs: Run[] = [];

  for (const step of DIRECTION_STEPS) {
    for (let row = 0; row < size; row += 1) {
      for (let col = 0; col < size; col += 1) {
        if (!owns({ row, col })) {
          continue;
        }
        const previous = { row: row - step.rowDelta, col: col - step.colDelta };
        if (owns(previous)) {
          continue;
        }

        const squares: Square[] = [];
        let current = { row, col };
        while (owns(current)) {
          squares.push(current);
          current = { row: current.row + step.rowDelta, col: current.col + step.colDelta };
        }

        if (squares.length >= 2) {
          runs.push({
            player,
            direction: step.direction,
            squares,
            length: squares.length,
            value: lineScore(squares.length),
          });
        }
      }
    }
  }

  return runs;
}

/**
 * A player's full score breakdown.
 *
 * Singletons are only resolved once run membership is known across all four
 * directions, so a piece in a run anywhere is never also counted as a single.
 */
export function playerBreakdown(board: Board, player: Player): PlayerScore {
  const size = sideOf(board);
  const runs = findRuns(board, player);
  const inRun = new Set<number>();
  let runTotal = 0;

  for (const run of runs) {
    runTotal += run.value;
    for (const square of run.squares) {
      inRun.add(square.row * size + square.col);
    }
  }

  const singletons: Square[] = [];
  for (let index = 0; index < board.length; index += 1) {
    if (board[index] === player && !inRun.has(index)) {
      singletons.push(squareFromIndex(index, size));
    }
  }

  return {
    total: runTotal + singletons.length,
    runTotal,
    singletonTotal: singletons.length,
    runs,
    singletons,
  };
}

export function scoreBreakdown(board: Board): ScoreBreakdown {
  return {
    playerOne: playerBreakdown(board, PLAYER_ONE),
    playerTwo: playerBreakdown(board, PLAYER_TWO),
  };
}

export function scorePlayer(board: Board, player: Player): number {
  return playerBreakdown(board, player).total;
}

export function scoreBoard(board: Board): ScoreByPlayer {
  return {
    playerOne: scorePlayer(board, PLAYER_ONE),
    playerTwo: scorePlayer(board, PLAYER_TWO),
  };
}

/**
 * Player 1's lead in half-points once Player 2's handicap is applied.
 *
 * Raw scores are integers, so with a half-point handicap (such as the standard
 * 5½) this is odd and never zero, and the game cannot be drawn. A whole-point
 * handicap makes it even, and 0 is a draw.
 */
export function marginHalfPoints(
  scores: ScoreByPlayer,
  handicapHalfPoints: number = PLAYER_TWO_HANDICAP_HALF_POINTS,
): number {
  return scores.playerOne * 2 - (scores.playerTwo * 2 + handicapHalfPoints);
}

/** Who is ahead once the handicap is applied, or `null` when level. */
export function leaderAfterHandicap(
  scores: ScoreByPlayer,
  handicapHalfPoints: number = PLAYER_TWO_HANDICAP_HALF_POINTS,
): Player | null {
  const margin = marginHalfPoints(scores, handicapHalfPoints);
  return margin > 0 ? PLAYER_ONE : margin < 0 ? PLAYER_TWO : null;
}

/** The terminal result, or `null` while the board still has empty squares. */
export function resultIfFull(
  board: Board,
  handicapHalfPoints: number = PLAYER_TWO_HANDICAP_HALF_POINTS,
): GameResult | null {
  if (!isBoardFull(board)) {
    return null;
  }

  const scores = scoreBoard(board);
  return {
    scores,
    winner: leaderAfterHandicap(scores, handicapHalfPoints),
    marginHalfPoints: marginHalfPoints(scores, handicapHalfPoints),
  };
}
