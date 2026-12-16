import { useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router";

import {
  formatSquare,
  isStandardVariant,
  scoreBoard,
  type Game,
  type ScoreByPlayer,
} from "@poe2/rules";

import { BOT_GAME_TITLE, useDocumentTitle } from "../../app/document-title.ts";
import { BOT_PATH, botGamePath, botReviewPath } from "../../app/routes.ts";
import { ScorePanel } from "../../board/score-panel.tsx";
import { useClock } from "../../runtime/context.ts";
import { Button, LinkButton } from "../../ui/button.tsx";
import { EYEBROW, H_XL, STACK, TWO_UP } from "../../ui/classes.ts";
import { Chip } from "../../ui/chip.tsx";
import { Modal } from "../../ui/modal.tsx";
import { StatusNote } from "../../ui/status-note.tsx";
import type { StatusTone } from "../../ui/status-tone.ts";
import { useDisplaySettings } from "../display-settings/display-settings-context.ts";
import { timelineLook } from "../display-settings/display-settings.ts";
import { GameBoardCard } from "../game/game-board-card.tsx";
import type { MoveGate } from "../game/game-state.ts";
import { MoveHistory } from "../game/move-history.tsx";
import { ResignControl } from "../game/resign-control.tsx";
import { describeMargin, resultFor } from "../outcome.ts";
import { formatClock, formatTimeControl } from "../time-control.ts";
import { VariantChip } from "../variant-chip.tsx";
import {
  botGameOutcome,
  botPlayedGame,
  humanClockAt,
  isHumanTurn,
  startBotGame,
  type BotGame,
  type BotGameOutcome,
} from "./bot-game.ts";
import { BotGameMissing } from "./bot-game-missing.tsx";
import { botGameStore } from "./bot-game-storage.ts";
import { describeOpponent } from "./bot-opponent.ts";
import { useBotGame } from "./use-bot-game.ts";

const NO_CLOCK_GRAPH = "Bot games have no time graph.";

export function BotGamePage() {
  useDocumentTitle(BOT_GAME_TITLE);
  const gameId = useParams()["gameId"] ?? "";
  // A new game starts from a clean page, never from the last one's state.
  return <BotGameView key={gameId} gameId={gameId} />;
}

function BotGameView({ gameId }: { readonly gameId: string }) {
  // A game already decided when the page opens is read in the replay.
  const [finishedOnArrival] = useState(() => (botGameStore.game(gameId)?.outcome ?? null) !== null);
  const control = useBotGame(gameId);
  const [resultClosed, setResultClosed] = useState(false);
  const displaySettings = useDisplaySettings().settings;
  const clock = useClock();
  const navigate = useNavigate();
  const { game, position } = control;

  if (finishedOnArrival) {
    return <Navigate to={botReviewPath(gameId)} replace />;
  }
  if (game === null || position === null) {
    return <BotGameMissing />;
  }

  const seat = game.humanSeat;
  const played = botPlayedGame(game, position);
  const scores = scoreBoard(position.board);
  const yourTurn = isHumanTurn(game);
  const clockLeft = humanClockAt(game, control.now);
  const gate: MoveGate = { allowed: game.outcome === null && yourTurn };
  const standing = describeStanding(game, position);
  // The panel marks your side "you" itself.
  const you = <span>Player {seat}</span>;
  const bot = <span>The bot</span>;

  const playAgain = (): void => {
    const next = startBotGame({
      id: crypto.randomUUID(),
      now: clock.wallNow(),
      variant: game.variant,
      humanSeat: game.humanSeat,
      opponent: game.opponent,
      timeControl: game.timeControl,
    });
    botGameStore.save(next);
    void navigate(botGamePath(next.id));
  };

  return (
    <div className={TWO_UP}>
      <div className={STACK}>
        <div>
          <p className={EYEBROW}>Game</p>
          <h1 className={H_XL}>
            <span className={seat === 1 ? "text-pen-1-text" : "text-pen-2-text"}>You</span>{" "}
            <span className="text-ink-3">vs</span>{" "}
            <span className={seat === 1 ? "text-pen-2-text" : "text-pen-1-text"}>the bot</span>
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            <Chip tone={seat === 1 ? "player-1" : "player-2"}>You are Player {seat}</Chip>
            <Chip>{describeOpponent(game.opponent, game.variant.boardSize)}</Chip>
            <Chip>{formatTimeControl(game.timeControl)}</Chip>
            {isStandardVariant(game.variant) ? null : <VariantChip variant={game.variant} />}
          </div>
        </div>

        <StatusNote tone={standing.tone} title={standing.title} detail={standing.detail} />

        {control.failure === null ? null : (
          <StatusNote
            tone="alarm"
            title="The bot couldn't move"
            detail={control.failure}
            live="alert"
          >
            <Button size="sm" className="mt-3" onClick={control.retry}>
              Try again
            </Button>
          </StatusNote>
        )}

        <GameBoardCard
          key={game.id}
          game={played}
          seat={seat}
          gate={gate}
          pendingSquare={null}
          onPlay={control.play}
          showLadder={displaySettings.exponentLadder}
          look={timelineLook(displaySettings)}
        />
      </div>

      <div className={STACK}>
        <ScorePanel
          titleId="bot-score-title"
          scores={scores}
          handicapHalfPoints={game.variant.handicapHalfPoints}
          nameOne={seat === 1 ? you : bot}
          nameTwo={seat === 1 ? bot : you}
          viewerSeat={seat}
          running={game.outcome === null && yourTurn && clockLeft !== null ? seat : null}
          thinking={played.sideToMove}
          {...(clockLeft === null
            ? {}
            : seat === 1
              ? { clockOne: formatClock(clockLeft) }
              : { clockTwo: formatClock(clockLeft) })}
        />

        <MoveHistory
          moves={game.moves}
          moveTimesMs={game.moveTimesMs}
          clockUnavailable={NO_CLOCK_GRAPH}
        />

        {/* Bottom-aligned, so a resign's confirmation keeps its buttons in line with the rest. */}
        <div className="flex flex-wrap items-end gap-3">
          <LinkButton to={BOT_PATH} variant="quiet" size="sm">
            New game
          </LinkButton>
          {game.outcome === null ? (
            <ResignControl canResign pending={false} onResign={control.resign} />
          ) : (
            <LinkButton to={botReviewPath(game.id)} variant="surface" size="sm">
              Review
            </LinkButton>
          )}
        </div>
      </div>

      {game.outcome !== null && !resultClosed ? (
        <BotResultDialog
          game={game}
          outcome={game.outcome}
          scores={scores}
          onPlayAgain={playAgain}
          onDismiss={() => {
            setResultClosed(true);
          }}
        />
      ) : null}
    </div>
  );
}

interface Standing {
  readonly tone: StatusTone;
  readonly title: string;
  readonly detail: string | null;
}

/** The game in a line: whose turn, or how it ended. The result dialog has the rest. */
function describeStanding(game: BotGame, position: Game): Standing {
  if (game.outcome === null) {
    if (isHumanTurn(game)) {
      const last = position.moves.at(-1);
      return {
        tone: "info",
        title: "Your turn",
        detail: last === undefined ? null : `The bot played ${formatSquare(last)}.`,
      };
    }
    return { tone: "wait", title: "The bot is thinking…", detail: null };
  }

  const result = resultFor(botGameOutcome(game.outcome), game.humanSeat);
  return {
    tone: result === "won" ? "info" : result === "lost" ? "alarm" : "wait",
    title: result === "won" ? "You won" : result === "lost" ? "You lost" : "Draw",
    detail: null,
  };
}

function BotResultDialog({
  game,
  outcome,
  scores,
  onPlayAgain,
  onDismiss,
}: {
  readonly game: BotGame;
  readonly outcome: BotGameOutcome;
  readonly scores: ScoreByPlayer;
  readonly onPlayAgain: () => void;
  readonly onDismiss: () => void;
}) {
  const recorded = botGameOutcome(outcome);
  const result = resultFor(recorded, game.humanSeat);
  const won = result === "won";

  return (
    <Modal labelledBy="bot-result-title" onDismiss={onDismiss}>
      <div className="result-rise">
        <p
          className={`text-xs font-medium tracking-wide uppercase ${won ? "text-pen-1-text" : "text-ink-3"}`}
        >
          Bot game
        </p>
        <h2
          id="bot-result-title"
          className={`mt-1 font-display text-3xl leading-none font-medium tracking-tight ${
            won ? "text-pen-1-text" : "text-ink"
          }`}
        >
          {won ? "You won" : result === "lost" ? "You lost" : "Draw"}
        </h2>
        <p className="mt-2 text-lg text-ink">
          {describeMargin(recorded, scores, game.variant.handicapHalfPoints)}
        </p>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <LinkButton to={botReviewPath(game.id)} variant="primary">
            Review
          </LinkButton>
          <Button variant="surface" size="sm" onClick={onPlayAgain}>
            Play again
          </Button>
          <Button variant="quiet" size="sm" onClick={onDismiss}>
            Close
          </Button>
        </div>
      </div>
    </Modal>
  );
}
