import { useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router";

import {
  cellCount,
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
import { CARD, EYEBROW, H_LG, H_XL, HINT, NOTE, STACK, TWO_UP } from "../../ui/classes.ts";
import { Chip } from "../../ui/chip.tsx";
import { Modal } from "../../ui/modal.tsx";
import { StatusNote } from "../../ui/status-note.tsx";
import type { StatusTone } from "../../ui/status-tone.ts";
import { useBoardMarks } from "../board-marks/board-marks-context.ts";
import { marksFor } from "../board-marks/board-marks.ts";
import { useDisplaySettings } from "../display-settings/display-settings-context.ts";
import { timelineLook } from "../display-settings/display-settings.ts";
import { GameBoardCard } from "../game/game-board-card.tsx";
import type { MoveGate } from "../game/game-state.ts";
import { MoveHistory } from "../game/move-history.tsx";
import { ResignControl } from "../game/resign-control.tsx";
import { describeMargin, isDecidedOnPoints, resultFor } from "../outcome.ts";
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
import { botGameStore } from "./bot-game-storage.ts";
import { describeOpponent, formatLimit, playsPerfectly, searchName } from "./bot-opponent.ts";
import { useBotGame } from "./use-bot-game.ts";

const NO_CLOCK_GRAPH = "Only your clock runs against the bot, so there is no graph of time left.";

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
  const boardMarks = useBoardMarks().chosen;
  const displaySettings = useDisplaySettings().settings;
  const clock = useClock();
  const navigate = useNavigate();
  const { game, position } = control;

  if (finishedOnArrival) {
    return <Navigate to={botReviewPath(gameId)} replace />;
  }
  if (game === null || position === null) {
    return <Missing />;
  }

  const seat = game.humanSeat;
  const played = botPlayedGame(game, position);
  const scores = scoreBoard(position.board);
  const yourTurn = isHumanTurn(game);
  const clockLeft = humanClockAt(game, control.now);
  const gate: MoveGate =
    game.outcome !== null
      ? { allowed: false, reason: "This game is over." }
      : yourTurn
        ? { allowed: true, reason: null }
        : {
            allowed: false,
            reason:
              control.failure === null
                ? "The bot is choosing its move."
                : "The bot could not choose a move.",
          };
  const standing = describeStanding(game, position, scores);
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
          <p className={EYEBROW}>Against the bot</p>
          <h1 className={H_XL}>
            <span className={seat === 1 ? "text-pen-1-text" : "text-pen-2-text"}>You</span>{" "}
            <span className="text-ink-3">vs</span>{" "}
            <span className={seat === 1 ? "text-pen-2-text" : "text-pen-1-text"}>the bot</span>
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            <Chip tone={seat === 1 ? "player-1" : "player-2"}>You are Player {seat}</Chip>
            <Chip>{game.outcome === null ? "In play" : "Finished"}</Chip>
            <Chip>{describeOpponent(game.opponent, game.variant.boardSize)}</Chip>
            <Chip>
              {game.timeControl.kind === "untimed"
                ? "No clock"
                : `Your clock: ${formatTimeControl(game.timeControl)}`}
            </Chip>
            {isStandardVariant(game.variant) ? null : <VariantChip variant={game.variant} />}
          </div>
        </div>

        <StatusNote tone={standing.tone} title={standing.title} detail={standing.detail} />

        {control.failure === null ? null : (
          <StatusNote
            tone="alarm"
            title="The bot could not choose a move"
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
          showingGains={marksFor(boardMarks, false).squareGains}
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
        >
          {clockLeft === null ? null : (
            <p className={HINT}>
              Your clock: {formatTimeControl(game.timeControl)}. It runs on your turn and never
              pauses. The bot has no clock.
            </p>
          )}
        </ScorePanel>

        <MoveHistory
          moves={game.moves}
          moveTimesMs={game.moveTimesMs}
          clockUnavailable={NO_CLOCK_GRAPH}
        />

        <div className="flex flex-wrap items-center gap-3">
          <LinkButton to={BOT_PATH} variant="quiet" size="sm">
            {game.outcome === null ? "Set up another game" : "Back to the bot"}
          </LinkButton>
          {game.outcome === null ? (
            <ResignControl canResign pending={false} onResign={control.resign} />
          ) : (
            <LinkButton to={botReviewPath(game.id)} variant="surface" size="sm">
              Review the game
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
  readonly detail: string;
}

function describeStanding(game: BotGame, position: Game, scores: ScoreByPlayer): Standing {
  const squares = cellCount(game.variant.boardSize);
  const move = game.moves.length + 1;

  if (game.outcome === null) {
    if (isHumanTurn(game)) {
      const last = position.moves.at(-1);
      return {
        tone: "info",
        title: "Your turn",
        detail: `Move ${String(move)} of ${String(squares)}.${
          last === undefined ? "" : ` The bot played ${formatSquare(last)}.`
        } Choose an empty square.`,
      };
    }
    return {
      tone: "wait",
      title: "The bot is thinking",
      detail: `Move ${String(move)} of ${String(squares)}. ${thinking(game)}`,
    };
  }

  const outcome = botGameOutcome(game.outcome);
  const result = resultFor(outcome, game.humanSeat);
  if (result === "drew") {
    return {
      tone: "wait",
      title: "A draw",
      detail: "The board is full, and the handicap left the scores exactly level.",
    };
  }
  const margin = describeMargin(outcome, scores, game.variant.handicapHalfPoints);
  return {
    tone: result === "won" ? "info" : "alarm",
    title: result === "won" ? `You won ${margin}` : `You lost ${margin}`,
    detail: explain(game, game.outcome),
  };
}

function thinking(game: BotGame): string {
  if (playsPerfectly(game.variant.boardSize)) {
    return "It plays perfectly on this board.";
  }
  const { search, limit } = game.opponent;
  return `${searchName(search)}, ${formatLimit(search, limit)} for this move.`;
}

function explain(game: BotGame, outcome: BotGameOutcome): string {
  const squares = cellCount(game.variant.boardSize);
  if (isDecidedOnPoints(botGameOutcome(outcome))) {
    return `The board filled after ${String(squares)} moves, and the handicap decided what it was worth.`;
  }
  if (outcome.reason === "timeout") {
    return `Your clock ran out after ${String(game.moves.length)} of ${String(squares)} moves.`;
  }
  return `You resigned after ${String(game.moves.length)} of ${String(squares)} moves.`;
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
          Against the bot
        </p>
        <h2
          id="bot-result-title"
          className={`mt-1 font-display text-3xl leading-none font-medium tracking-tight ${
            won ? "text-pen-1-text" : "text-ink"
          }`}
        >
          {won ? "You won" : result === "lost" ? "You lost" : "A draw"}
        </h2>
        <p className="mt-2 text-lg text-ink">
          {describeMargin(recorded, scores, game.variant.handicapHalfPoints)}
        </p>
        <p className={`${NOTE} mt-1 text-sm`}>
          {result === "drew"
            ? "The board filled, and the handicap left the scores exactly level."
            : explain(game, outcome)}
        </p>
        <p className={`${HINT} mt-4 border-t border-line pt-4`}>
          {describeOpponent(game.opponent, game.variant.boardSize)}. The game is kept in this
          browser.
        </p>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <LinkButton to={botReviewPath(game.id)} variant="primary">
            Review the game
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

function Missing() {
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
