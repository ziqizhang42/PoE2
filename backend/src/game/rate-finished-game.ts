/** The repository finish hook that rates a rated game in its finishing transaction. */

import type { RatingLedger } from "../rating/ledger.js";
import type { GameRepositoryOptions } from "./repository.js";

export function rateFinishedGames(
  ledger: RatingLedger,
): NonNullable<GameRepositoryOptions["onGameFinished"]> {
  return async (executor, game, finish) => {
    if (!game.rated || game.playerTwo === null) {
      return;
    }
    // Rated games are the standard game, whose half-point handicap rules out a draw.
    if (finish.winner === null) {
      throw new Error(`rated game ${game.id} cannot end in a draw`);
    }

    await ledger.applyFinishedGame(executor, {
      gameId: game.id,
      playerOneId: game.playerOne.id,
      playerTwoId: game.playerTwo.id,
      winner: finish.winner,
    });
  };
}
