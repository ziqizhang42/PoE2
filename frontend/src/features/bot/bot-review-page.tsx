import { useSyncExternalStore } from "react";
import { Navigate, useParams } from "react-router";

import { REPLAY_TITLE, useDocumentTitle } from "../../app/document-title.ts";
import { BOT_PATH, botGamePath } from "../../app/routes.ts";
import { LinkButton } from "../../ui/button.tsx";
import { CARD, H_LG, NOTE } from "../../ui/classes.ts";
import { replayMargin, type ReplayIdentity } from "../replay/replay-identity.ts";
import { ReplayView } from "../replay/replay-page.tsx";
import { botGameRecord, type BotGame, type BotGameOutcome } from "./bot-game.ts";
import { botGameStore } from "./bot-game-storage.ts";
import { describeOpponent } from "./bot-opponent.ts";

/** A finished game against the bot, in the replay with the engine's analysis. */
export function BotReviewPage() {
  useDocumentTitle(REPLAY_TITLE);
  const gameId = useParams()["gameId"] ?? "";
  const game = useSyncExternalStore(botGameStore.subscribe, () => botGameStore.game(gameId));

  if (game === null) {
    return (
      <div className="py-12">
        <div className={`${CARD} mx-auto max-w-md`}>
          <h1 className={H_LG}>This game is not in this browser</h1>
          <p className={NOTE}>
            Games against the bot are kept only in the browser they were played in. It may have been
            played elsewhere, or forgotten.
          </p>
          <LinkButton to={BOT_PATH} variant="primary" className="mt-4">
            Play the bot
          </LinkButton>
        </div>
      </div>
    );
  }
  if (game.outcome === null) {
    return <Navigate to={botGamePath(gameId)} replace />;
  }
  const finished = { ...game, outcome: game.outcome };
  const record = botGameRecord(finished);

  return (
    <ReplayView
      key={game.id}
      game={record}
      identity={botReplayIdentity(finished, replayMargin(record))}
      moveTimesMs={game.moveTimesMs}
    />
  );
}

function botReplayIdentity(
  game: BotGame & { readonly outcome: BotGameOutcome },
  margin: string,
): ReplayIdentity {
  const yourPen = game.humanSeat === 1 ? "text-pen-1-text" : "text-pen-2-text";
  const botPen = game.humanSeat === 1 ? "text-pen-2-text" : "text-pen-1-text";
  const you = <span className={yourPen}>You</span>;
  const { winner } = game.outcome;
  const headline =
    winner === null ? (
      <>
        {you} <span className="text-ink-3">drew with</span> <span className={botPen}>the bot</span>
      </>
    ) : winner === game.humanSeat ? (
      <>
        {you} <span className="text-ink-3">beat</span> <span className={botPen}>the bot</span>{" "}
        <span className="text-ink-3">{margin}</span>
      </>
    ) : (
      <>
        <span className={botPen}>The bot</span> <span className="text-ink-3">beat</span>{" "}
        <span className={yourPen}>you</span> <span className="text-ink-3">{margin}</span>
      </>
    );

  return {
    eyebrow: "A game against the bot",
    headline,
    stakes: {
      label: describeOpponent(game.opponent, game.variant.boardSize),
      tone: "neutral",
    },
    nameOne: game.humanSeat === 1 ? "You" : "The bot",
    nameTwo: game.humanSeat === 1 ? "The bot" : "You",
    actions: (
      <LinkButton to={BOT_PATH} variant="quiet" size="sm">
        Your games against the bot
      </LinkButton>
    ),
  };
}
