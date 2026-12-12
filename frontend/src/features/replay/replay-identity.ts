/** What a replay is told about a finished game and who played it. */

import type { ReactNode } from "react";

import type { GameReplay } from "@poe2/protocol";
import { marginHalfPoints, scoreBoard, variantBase } from "@poe2/rules";

import { formatHalfPoints } from "../../board/half-points.ts";
import { gameAt } from "../move-tree/move-tree.ts";
import { isDecidedOnPoints } from "../outcome.ts";

/** A finished game as the replay reads it, whoever played it. */
export type ReplayRecord = Omit<GameReplay, "players">;

/** What a replay says about who played: its heading, names and links. */
export interface ReplayIdentity {
  readonly eyebrow: string;
  readonly headline: ReactNode;
  /** The first chip: whether the game was rated, or who it was against. */
  readonly stakes: { readonly label: string; readonly tone: "player-1" | "neutral" };
  readonly nameOne: ReactNode;
  readonly nameTwo: ReactNode;
  readonly actions: ReactNode;
}

/** "by 3½", "on time" or "by resignation": how the winner won. */
export function replayMargin(game: ReplayRecord): string {
  if (!isDecidedOnPoints(game.outcome)) {
    return game.outcome.reason === "timeout" ? "on time" : "by resignation";
  }
  const scores = scoreBoard(gameAt(game.moves, game.variant).board, variantBase(game.variant));
  return `by ${formatHalfPoints(marginHalfPoints(scores, game.variant.handicapHalfPoints))}`;
}
