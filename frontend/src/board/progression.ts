/** Replays authoritative moves to derive historical lead positions. */

import {
  applyMove,
  cellCount,
  createGame,
  leadOf,
  STANDARD_BASE,
  variantBase,
  type BaseId,
  type Board,
  type Player,
  type Square,
  type Variant,
} from "@poe2/rules";

import { formatHalfPoints } from "./half-points.ts";

export interface LeadPoint {
  readonly ply: number;
  /** `null` when level, which only a whole-point handicap allows. */
  readonly leader: Player | null;
  /** Player 1's margin; negative means Player 2 leads. */
  readonly marginHalfPoints: number;
}

/** Who leads after `ply` moves; under any base the leader is decided exactly. */
export function leadAt(
  board: Board,
  ply: number,
  handicapHalfPoints: number,
  base: BaseId = STANDARD_BASE,
): LeadPoint {
  return { ply, ...leadOf(board, handicapHalfPoints, base) };
}

export interface Progression {
  readonly points: readonly [LeadPoint, ...LeadPoint[]];
  /** Moves that fill the board, so a timeline can show how far the game got. */
  readonly capacity: number;
  /** Sampled after equal turns, plus the final board, to avoid odd-ply bias. */
  readonly leadChanges: number;
  readonly peakHalfPoints: number;
}

export function progression(moves: readonly Square[], variant: Variant): Progression {
  let game = createGame(variant);
  const handicap = variant.handicapHalfPoints;
  const base = variantBase(variant);
  const points: [LeadPoint, ...LeadPoint[]] = [leadAt(game.board, 0, handicap, base)];

  for (const [index, square] of moves.entries()) {
    const applied = applyMove(game, square);
    if (!applied.accepted) {
      throw new RangeError(`move ${index} is not legal`);
    }
    game = applied.game;
    points.push(leadAt(game.board, index + 1, handicap, base));
  }

  return {
    points,
    capacity: cellCount(variant.boardSize),
    leadChanges: countLeadChanges(points),
    peakHalfPoints: Math.max(...points.map((point) => Math.abs(point.marginHalfPoints))),
  };
}

export function pointAt(progression: Progression, ply: number): LeadPoint {
  const point = progression.points[ply];
  if (point === undefined) {
    throw new RangeError(`ply ${ply} is outside this progression`);
  }
  return point;
}

export function lastPly(progression: Progression): number {
  return progression.points.length - 1;
}

function isSampled(ply: number, finalPly: number): boolean {
  return ply % 2 === 0 || ply === finalPly;
}

function countLeadChanges(points: readonly LeadPoint[]): number {
  const finalPly = points.length - 1;
  let changes = 0;
  let previous: Player | null = null;

  for (const point of points) {
    // Drawing level hands the lead to no one, so it is not a change by itself.
    if (!isSampled(point.ply, finalPly) || point.leader === null) {
      continue;
    }
    if (previous !== null && point.leader !== previous) {
      changes += 1;
    }
    previous = point.leader;
  }

  return changes;
}

/** Accessible text equivalent of the visual lead strip. */
export function describeProgression(
  progression: Progression,
  currentPly: number,
  boardFull: boolean,
): string {
  const point = pointAt(progression, currentPly);
  const leader = point.leader === null ? null : `Player ${String(point.leader)}`;
  const lead = formatHalfPoints(point.marginHalfPoints);

  if (currentPly === 0) {
    return leader === null
      ? "Who leads after each move. No moves played yet, and the handicap leaves the players level."
      : `Who leads after each move. No moves played yet, and ${leader} is ahead by ${lead} on the handicap alone.`;
  }

  const standing =
    leader === null
      ? boardFull
        ? "The players finished level with the board full."
        : `The players are level after move ${String(currentPly)}.`
      : boardFull
        ? `${leader} finished ahead by ${lead} with the board full.`
        : `${leader} leads by ${lead} after move ${String(currentPly)}.`;

  return `Who leads after each move. ${standing} ${describeChanges(progression.leadChanges)}`;
}

function describeChanges(changes: number): string {
  if (changes === 0) {
    return "The lead has not changed hands.";
  }
  if (changes === 1) {
    return "The lead has changed hands once.";
  }
  return `The lead has changed hands ${String(changes)} times.`;
}
