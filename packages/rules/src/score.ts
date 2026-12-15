import {
  isBoardFull,
  MAX_BOARD_SIZE,
  PLAYER_ONE,
  PLAYER_TWO,
  sideOf,
  squareFromIndex,
} from "./board.js";
import type { Board, Player, Square } from "./board.js";
import { lineValue, signAtBase, STANDARD_BASE } from "./base.js";
import type { BaseId } from "./base.js";

/** base^(length - 1): 2^(length - 1) in the standard game. A line can be no longer than the board is wide. */
export function lineScore(length: number, base: BaseId = STANDARD_BASE): number {
  if (!Number.isInteger(length) || length < 1 || length > MAX_BOARD_SIZE) {
    throw new RangeError(`length must be an integer from 1 through ${String(MAX_BOARD_SIZE)}`);
  }
  return lineValue(length, base);
}

/**
 * Player 2's handicap in the standard game, in half-points: 14 is 7 points, a
 * whole number, so a full board can end level and the game drawn. It was 5½
 * points (11) until the engine settled on 7.
 */
export const PLAYER_TWO_HANDICAP_HALF_POINTS = 14;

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
  /** Raw board scores, before the handicap: whole numbers under the standard base 2. */
  readonly scores: ScoreByPlayer;
  /** `null` for a draw, which only a whole-point handicap allows. */
  readonly winner: Player | null;
  /**
   * Player 1's lead in half-points after the handicap; 0 is a draw. Under
   * another base it need not be whole, but its sign is always the winner's.
   */
  readonly marginHalfPoints: number;
}

/**
 * Every maximal run of `player` with length >= 2, across all four directions.
 *
 * A square only starts a run when the previous square along that direction is
 * not the same player, so each maximal run is emitted exactly once and no run
 * is ever a subset of another in the same direction.
 */
function findRuns(board: Board, player: Player, base: BaseId): readonly Run[] {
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
            value: lineScore(squares.length, base),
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
export function playerBreakdown(
  board: Board,
  player: Player,
  base: BaseId = STANDARD_BASE,
): PlayerScore {
  const size = sideOf(board);
  const runs = findRuns(board, player, base);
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

export function scoreBreakdown(board: Board, base: BaseId = STANDARD_BASE): ScoreBreakdown {
  return {
    playerOne: playerBreakdown(board, PLAYER_ONE, base),
    playerTwo: playerBreakdown(board, PLAYER_TWO, base),
  };
}

export function scorePlayer(board: Board, player: Player, base: BaseId = STANDARD_BASE): number {
  return playerBreakdown(board, player, base).total;
}

export function scoreBoard(board: Board, base: BaseId = STANDARD_BASE): ScoreByPlayer {
  return {
    playerOne: scorePlayer(board, PLAYER_ONE, base),
    playerTwo: scorePlayer(board, PLAYER_TWO, base),
  };
}

/**
 * Player 1's lead over Player 2 after the handicap, as whole counts of each
 * power of the base: index k counts base^k, doubled so the handicap's half
 * points stay whole. Its sign at the base, which `signAtBase` finds exactly,
 * is the leader.
 */
function leadTerms(breakdown: ScoreBreakdown, handicapHalfPoints: number): number[] {
  const terms: number[] = [-handicapHalfPoints];
  const add = (score: PlayerScore, sign: number): void => {
    terms[0] = (terms[0] ?? 0) + sign * 2 * score.singletons.length;
    for (const run of score.runs) {
      terms[run.length - 1] = (terms[run.length - 1] ?? 0) + sign * 2;
    }
  };
  add(breakdown.playerOne, 1);
  add(breakdown.playerTwo, -1);
  return Array.from(terms, (term) => term ?? 0);
}

/**
 * Player 1's lead in half-points once Player 2's handicap is applied.
 *
 * Under the standard base raw scores are integers, so with a half-point
 * handicap (such as 5½) this is odd and never zero, and the game cannot be
 * drawn. A whole-point handicap (such as the standard 7) makes it even, and 0
 * is a draw.
 * Under another base it is a double, near enough to show, and level when the
 * difference is only rounding; `exactLeader` says who really leads.
 */
export function marginHalfPoints(
  scores: ScoreByPlayer,
  handicapHalfPoints: number = PLAYER_TWO_HANDICAP_HALF_POINTS,
): number {
  const margin = scores.playerOne * 2 - (scores.playerTwo * 2 + handicapHalfPoints);
  // Doubles leave a hair where scores under another base tie; one this small
  // next to the scores is that hair, so the pair reads as level.
  const scale = scores.playerOne * 2 + scores.playerTwo * 2 + handicapHalfPoints;
  return Math.abs(margin) <= scale * TIE_TOLERANCE ? 0 : margin;
}

/** Far above the rounding of any score's sum and far below any real difference. */
const TIE_TOLERANCE = 1e-12;

/** Who is ahead once the handicap is applied, or `null` when level. */
export function leaderAfterHandicap(
  scores: ScoreByPlayer,
  handicapHalfPoints: number = PLAYER_TWO_HANDICAP_HALF_POINTS,
): Player | null {
  const margin = marginHalfPoints(scores, handicapHalfPoints);
  return margin > 0 ? PLAYER_ONE : margin < 0 ? PLAYER_TWO : null;
}

/**
 * Who leads `board` once the handicap is applied, or `null` when level,
 * decided exactly under any base. Scores close enough to round to the same
 * double still have a leader.
 */
export function exactLeader(
  board: Board,
  handicapHalfPoints: number = PLAYER_TWO_HANDICAP_HALF_POINTS,
  base: BaseId = STANDARD_BASE,
): Player | null {
  const sign = signAtBase(leadTerms(scoreBreakdown(board, base), handicapHalfPoints), base);
  return sign > 0 ? PLAYER_ONE : sign < 0 ? PLAYER_TWO : null;
}

/** Who leads after the handicap, decided exactly, and by how much in half-points. */
export interface Lead {
  /** `null` when level. */
  readonly leader: Player | null;
  /**
   * Player 1's lead, near enough to show: whole under the standard base, and
   * under any base 0 exactly when level and signed as the leader.
   */
  readonly marginHalfPoints: number;
}

export function leadOf(
  board: Board,
  handicapHalfPoints: number = PLAYER_TWO_HANDICAP_HALF_POINTS,
  base: BaseId = STANDARD_BASE,
  scores: ScoreByPlayer = scoreBoard(board, base),
): Lead {
  const leader = exactLeader(board, handicapHalfPoints, base);
  const margin = marginHalfPoints(scores, handicapHalfPoints);
  if (leader === null) {
    return { leader, marginHalfPoints: 0 };
  }
  // Doubles can lean the wrong way by a hair; the exact leader decides.
  const sign = leader === PLAYER_ONE ? 1 : -1;
  return { leader, marginHalfPoints: Math.sign(margin) === sign ? margin : sign * Number.EPSILON };
}

/** The terminal result, or `null` while the board still has empty squares. */
export function resultIfFull(
  board: Board,
  handicapHalfPoints: number = PLAYER_TWO_HANDICAP_HALF_POINTS,
  base: BaseId = STANDARD_BASE,
): GameResult | null {
  if (!isBoardFull(board)) {
    return null;
  }

  const scores = scoreBoard(board, base);
  const lead = leadOf(board, handicapHalfPoints, base, scores);
  return { scores, winner: lead.leader, marginHalfPoints: lead.marginHalfPoints };
}
