import { useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router";

import { isStandardVariant, type Square } from "@poe2/rules";

import { GAME_TITLE, useDocumentTitle } from "../../app/document-title.ts";
import { LOBBY_PATH, replayPath } from "../../app/routes.ts";
import { useSession } from "../../auth/queries.ts";
import { isNotFound } from "../../games/errors.ts";
import { useGameReplay } from "../../games/queries.ts";
import {
  useGame,
  useGameReceivedAtMs,
  useLiveCommands,
  useLiveStatus,
  useLiveSynced,
  useLiveUserId,
  useReconnectAttempts,
} from "../../live/hooks.ts";
import type { LiveStatus } from "../../live/store.ts";
import { PagePending } from "../../shell/page-pending.tsx";
import { PlayerLink } from "../../players/player-link.tsx";
import { Button, LinkButton } from "../../ui/button.tsx";
import { CARD, EYEBROW, H_LG, H_XL, NOTE, STACK, TWO_UP } from "../../ui/classes.ts";
import { Chip } from "../../ui/chip.tsx";
import { StatusNote } from "../../ui/status-note.tsx";
import { describeConnection, type ConnectionDescription } from "../connection.ts";
import { useCommandRunner } from "../use-command-runner.ts";
import { GameBoardCard } from "./game-board-card.tsx";
import { describeStanding, moveGate, playersBySeat, seatOf } from "./game-state.ts";
import { liveClockUnavailable } from "./clock-graph-model.ts";
import { LiveClockGraph } from "./live-clock-graph.tsx";
import { MoveHistory } from "./move-history.tsx";
import {
  describeMoveFailure,
  describeResignationFailure,
  describeWithdrawalFailure,
} from "./move-failure.ts";
import { moveKey, pendingMoveSquare } from "./move-keys.ts";
import { useDisplaySettings } from "../display-settings/display-settings-context.ts";
import { timelineLook } from "../display-settings/display-settings.ts";
import { GameResultDialog } from "./game-result-dialog.tsx";
import { ResignControl } from "./resign-control.tsx";
import { ScoreReadout } from "./score-readout.tsx";
import { formatTimeControl } from "../time-control.ts";
import { VariantChip } from "../variant-chip.tsx";

const RESIGN_KEY = "resign";
const WITHDRAW_KEY = "withdraw";

export function GamePage() {
  useDocumentTitle(GAME_TITLE);
  const params = useParams();
  const gameId = params["gameId"] ?? "";

  const session = useSession();
  const liveStatus = useLiveStatus();
  const liveUserId = useLiveUserId();
  const reconnectAttempts = useReconnectAttempts();
  const liveGame = useGame(gameId);
  const gameReceivedAtMs = useGameReceivedAtMs(gameId);
  const synced = useLiveSynced();
  const commands = useLiveCommands();
  const runner = useCommandRunner(describeMoveFailure);
  const displaySettings = useDisplaySettings().settings;
  const ladderChosen = displaySettings.exponentLadder;
  const look = timelineLook(displaySettings);
  const navigate = useNavigate();
  // Scope result dismissal to one game.
  const [resultClosed, setResultClosed] = useState<string | null>(null);

  const viewer = session.data ?? null;
  // Ignore snapshots left from the previous session during socket restart.
  const attached = viewer !== null && liveUserId === viewer.id;
  const game = attached ? liveGame : null;
  const status: LiveStatus = attached ? liveStatus : "connecting";

  if (viewer === null) {
    return null;
  }

  const connection = describeConnection(status, reconnectAttempts);

  if (game === null) {
    // Absence is authoritative only after the opening sequence completes.
    return (
      <GameNotShown
        gameId={gameId}
        status={status}
        connection={connection}
        synced={attached && synced}
      />
    );
  }

  const seat = seatOf(game, viewer);

  if (seat === null) {
    return (
      <Missing
        title="You're not in this game"
        detail="Only its two players can open a game in progress."
      />
    );
  }

  const standing = describeStanding(game, seat);
  const players = playersBySeat(game);
  const pendingSquare = pendingMoveSquare(runner.pending);
  const gate = moveGate(game, seat, connection.canCommand, pendingSquare !== null);
  const clockUnavailable = liveClockUnavailable(game);
  const showScore =
    game.status === "active" ||
    game.status === "finished" ||
    (game.status === "waiting" && game.timeControl.kind === "timed");
  const showLadder = ladderChosen && (game.status === "active" || game.status === "finished");

  const play = (square: Square): void => {
    if (!gate.allowed) {
      return;
    }

    runner.run(moveKey(square), () =>
      commands.playMove({ gameId: game.id, expectedRevision: game.revision, square }),
    );
  };

  const withdraw = (): void => {
    // Navigate explicitly because withdrawal removes this game from the store.
    runner.run(
      WITHDRAW_KEY,
      async () => {
        const result = await commands.cancelLobby(game.id);
        if (result.ok) {
          await navigate(LOBBY_PATH);
        }
        return result;
      },
      describeWithdrawalFailure,
    );
  };

  const resign = (): void => {
    // Use the latest snapshot revision after the confirmation step.
    runner.run(
      RESIGN_KEY,
      () => commands.resignGame({ gameId: game.id, expectedRevision: game.revision }),
      describeResignationFailure,
    );
  };

  return (
    <div className={TWO_UP}>
      <div className={STACK}>
        <div>
          <p className={EYEBROW}>Game</p>
          <h1 className={H_XL}>
            {players.playerOne === null ? (
              <span className="text-pen-1-text">an open seat</span>
            ) : (
              <PlayerLink username={players.playerOne.username} className="text-pen-1-text" />
            )}{" "}
            <span className="text-ink-3">vs</span>{" "}
            {players.playerTwo === null ? (
              <span className="text-pen-2-text">an open seat</span>
            ) : (
              <PlayerLink username={players.playerTwo.username} className="text-pen-2-text" />
            )}
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            <Chip tone={seat === 1 ? "player-1" : "player-2"}>You are Player {seat}</Chip>
            <Chip tone={game.rated ? "player-1" : "neutral"}>
              {game.rated ? "Rated" : "Casual"}
            </Chip>
            <Chip>{formatTimeControl(game.timeControl)}</Chip>
            {isStandardVariant(game.variant) ? null : <VariantChip variant={game.variant} />}
          </div>
        </div>

        <StatusNote tone={standing.tone} title={standing.title} detail={standing.detail} />

        {connection.canCommand ? null : (
          <StatusNote
            tone={connection.tone}
            title={connection.title}
            detail={connection.detail}
            live="none"
          />
        )}

        {runner.failure === null ? null : (
          <StatusNote
            tone="alarm"
            title={failureTitle(runner.failureKey)}
            detail={runner.failure}
            live="alert"
          />
        )}

        <GameBoardCard
          key={game.id}
          game={game}
          seat={seat}
          gate={gate}
          pendingSquare={pendingSquare}
          onPlay={play}
          showLadder={showLadder}
          look={look}
        />
      </div>

      <div className={STACK}>
        {/* A timed lobby already has meaningful configured balances. */}
        {showScore ? (
          <ScoreReadout game={game} seat={seat} receivedAtMs={gameReceivedAtMs} />
        ) : null}
        <MoveHistory
          moves={game.moves}
          {...(clockUnavailable === null
            ? { clockGraph: <LiveClockGraph game={game} receivedAtMs={gameReceivedAtMs} /> }
            : { clockUnavailable })}
        />

        {/* Bottom-aligned, so a resign's confirmation keeps its buttons in line with the rest. */}
        <div className="flex flex-wrap items-end gap-3">
          <LinkButton to={LOBBY_PATH} variant="quiet" size="sm">
            Back to the lobby
          </LinkButton>
          {game.status === "waiting" ? (
            <Button
              variant="danger"
              size="sm"
              disabled={!connection.canCommand || runner.pending !== null}
              onClick={withdraw}
            >
              {runner.pending === WITHDRAW_KEY ? "Cancelling…" : "Cancel game"}
            </Button>
          ) : null}
          {game.status === "active" ? (
            <ResignControl
              canResign={connection.canCommand && runner.pending === null}
              pending={runner.pending === RESIGN_KEY}
              onResign={resign}
            />
          ) : null}
        </div>
      </div>

      {game.status === "finished" && resultClosed !== game.id ? (
        <GameResultDialog
          game={game}
          seat={seat}
          viewer={viewer}
          onDismiss={() => {
            setResultClosed(game.id);
          }}
        />
      ) : null}
    </div>
  );
}

function failureTitle(key: string | null): string {
  if (key === WITHDRAW_KEY) {
    return "Cancel not confirmed";
  }
  if (key === RESIGN_KEY) {
    return "Resignation not confirmed";
  }
  return "Move not confirmed";
}

type GameNotShownProps = {
  gameId: string;
  status: LiveStatus;
  connection: ConnectionDescription;
  synced: boolean;
};

function GameNotShown({ gameId, status, connection, synced }: GameNotShownProps) {
  if (status !== "ready") {
    return (
      <div className="py-8">
        <div className="mx-auto max-w-xl">
          <StatusNote tone={connection.tone} title={connection.title} detail={connection.detail} />
        </div>
      </div>
    );
  }

  if (!synced) {
    return <PagePending label="Loading game…" />;
  }

  return <RuledOut gameId={gameId} />;
}

/** Resolves a game omitted from the open-game sync against the finished archive. */
function RuledOut({ gameId }: { gameId: string }) {
  const replay = useGameReplay(gameId);

  if (replay.isPending) {
    return <PagePending label="Loading game…" />;
  }

  if (replay.isSuccess) {
    return <Navigate to={replayPath(gameId)} replace />;
  }

  if (!isNotFound(replay.error)) {
    return (
      <ArchiveFailure
        detail={replay.error.message}
        retrying={replay.isFetching}
        onRetry={() => {
          void replay.refetch();
        }}
      />
    );
  }

  return (
    <Missing title="Game not found" detail="It doesn't exist, or it isn't one of your games." />
  );
}

function ArchiveFailure({
  detail,
  retrying,
  onRetry,
}: {
  detail: string;
  retrying: boolean;
  onRetry: () => void;
}) {
  return (
    <div className="py-12">
      <div className={`${CARD} mx-auto max-w-md`}>
        <h1 className={H_LG}>Couldn't load the game</h1>
        <p className={NOTE}>{detail}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="primary" disabled={retrying} onClick={onRetry}>
            {retrying ? "Trying again…" : "Try again"}
          </Button>
          <LinkButton to={LOBBY_PATH} variant="quiet">
            Back to the lobby
          </LinkButton>
        </div>
      </div>
    </div>
  );
}

function Missing({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="py-12">
      <div className={`${CARD} mx-auto max-w-md`}>
        <h1 className={H_LG}>{title}</h1>
        <p className={NOTE}>{detail}</p>
        <LinkButton to={LOBBY_PATH} variant="primary" className="mt-4">
          Back to the lobby
        </LinkButton>
      </div>
    </div>
  );
}
