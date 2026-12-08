import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router";

import type { GameReplay } from "@poe2/protocol";
import {
  cellCount,
  isGameOver,
  isStandardVariant,
  marginHalfPoints,
  scoreBoard,
  sideToMove,
} from "@poe2/rules";

import { REPLAY_TITLE, useDocumentTitle } from "../../app/document-title.ts";
import { HOME_PATH, playerPath } from "../../app/routes.ts";
import { ExponentLadder } from "../../board/exponent-ladder.tsx";
import { EngineEvaluationStrip } from "../../board/engine-evaluation-strip.tsx";
import { engineEvaluationValueText } from "../../board/engine-evaluation.ts";
import { formatHalfPoints } from "../../board/half-points.ts";
import { frameAt, replayScript } from "../../board/replay-script.ts";
import { ScorePanel } from "../../board/score-panel.tsx";
import { Scrubber } from "../../board/scrubber.tsx";
import { usePlyNavigationKeys } from "../../board/use-ply-navigation-keys.ts";
import { useGameReplay } from "../../games/queries.ts";
import { isNotFound } from "../../games/errors.ts";
import { PagePending } from "../../shell/page-pending.tsx";
import { PlayerLink } from "../../players/player-link.tsx";
import { LinkButton } from "../../ui/button.tsx";
import { CARD, EYEBROW, H_LG, H_XL, HINT, NOTE, STACK, TWO_UP } from "../../ui/classes.ts";
import { Chip } from "../../ui/chip.tsx";
import { useDisplaySettings } from "../display-settings/display-settings-context.ts";
import { timelineLook } from "../display-settings/display-settings.ts";
import { AnalysisBoard } from "../analysis/analysis-board.tsx";
import { AnalysisReadout } from "../analysis/analysis-readout.tsx";
import { positionAnalysisSettings } from "../analysis/analysis-settings.ts";
import { useEngineSettings } from "../analysis/engine-settings-context.ts";
import {
  candidateLineAt,
  candidatePlacementGroups,
  type EngineAnalysisState,
  visibleEngineReport,
} from "../analysis/engine-analysis.ts";
import { engineSupports } from "../analysis/engine-support.ts";
import { useEngineAnalysis } from "../analysis/use-engine-analysis.ts";
import { ClockGraph } from "../game/clock-graph.tsx";
import { clockTraceEnd, replayClockTrace } from "../game/clock-graph-model.ts";
import { MoveHistory } from "../game/move-history.tsx";
import { MoveTreeCard } from "../move-tree/move-tree-card.tsx";
import { browserMoveTreeStorage } from "../move-tree/move-tree-storage.ts";
import { gameAt, lockedPly, siblingPath } from "../move-tree/move-tree.ts";
import { useMoveTree } from "../move-tree/use-move-tree.ts";
import { isDecidedOnPoints } from "../outcome.ts";
import { formatClock, formatTimeControl } from "../time-control.ts";
import { VariantChip } from "../variant-chip.tsx";
import {
  evaluationsThrough,
  visibleAnalysisPointAt,
  type GameAnalysisState,
} from "./game-analysis.ts";
import { GameAnalysisPanel } from "./game-analysis-panel.tsx";
import { replayAnalysisCardControls } from "./replay-analysis-controls.tsx";
import { useGameAnalysis } from "./use-game-analysis.ts";

export function ReplayPage() {
  useDocumentTitle(REPLAY_TITLE);
  const params = useParams();
  const gameId = params["gameId"] ?? "";
  const query = useGameReplay(gameId);

  if (query.isPending) {
    return <PagePending label="Fetching the game record…" />;
  }

  if (query.isError) {
    return isNotFound(query.error) ? (
      <Missing
        title="No such game"
        detail="No finished game has that address. A game still being played is not readable here until it is decided."
      />
    ) : (
      <Missing title="That game could not be fetched" detail={query.error.message} />
    );
  }

  // Reset playback when navigating directly between records.
  return <Replay key={query.data.id} game={query.data} />;
}

const AWAITING_SEARCH: EngineAnalysisState = {
  status: "analyzing",
  progress: null,
  previous: null,
  nodesPerSecond: null,
};

function Replay({ game }: { game: GameReplay }) {
  // Lines explored off the game are kept per game in this browser; the game
  // itself is locked in as the main line, so the record never changes.
  const variant = game.variant;
  const [storage] = useState(() =>
    browserMoveTreeStorage({ kind: "game", gameId: game.id, boardSize: variant.boardSize }),
  );
  const explore = useMoveTree({ variant, locked: game.moves, storage });
  const { tree, cursor, path, following } = explore;
  const { line, ply } = cursor;
  const finalPly = line.length;
  const script = useMemo(() => replayScript(line, variant), [line, variant]);
  const frame = frameAt(script, ply);
  const position = useMemo(() => gameAt(path, variant), [path, variant]);
  const gamePly = lockedPly(tree, path);
  const onGame = gamePly === path.length;
  const lineGamePly = lockedPly(tree, line);
  const gameFinalPly = game.moves.length;
  const hasAlternatives =
    siblingPath(tree, path, -1) !== null || siblingPath(tree, path, 1) !== null;
  const clockTrace = useMemo(() => replayClockTrace(game), [game]);
  const boardFull = isDecidedOnPoints(game.outcome);
  const finalScores = useMemo(
    () => scoreBoard(gameAt(game.moves, variant).board),
    [game.moves, variant],
  );
  const finalMarginHalfPoints = marginHalfPoints(finalScores, variant.handicapHalfPoints);
  const engineReady = engineSupports(variant);
  const gameAnalysis = useGameAnalysis({
    variant,
    moves: game.moves,
    terminalEvaluationHalfPoints: boardFull ? finalMarginHalfPoints : null,
  });
  // Without an engine for this board, nothing is ever searched.
  const analysisState: GameAnalysisState = engineReady
    ? gameAnalysis.state
    : { status: "unavailable", points: gameAnalysis.state.points };
  const analysis = { ...gameAnalysis, state: analysisState };
  const analyzeReplayPosition = analysis.analyzePosition;
  const cancelReplayAnalysis = analysis.cancel;
  // Positions off the game have no place in the game's analysis.
  const branchEngine = useEngineAnalysis(variant, path);
  const analyzeBranch = branchEngine.analyze;
  const cancelBranch = branchEngine.cancel;
  const { settings, saveSettings } = useEngineSettings();
  const livePositionSettings = useMemo(
    () => positionAnalysisSettings(settings.liveAnalysisTimeMs, settings.candidateCount),
    [settings.candidateCount, settings.liveAnalysisTimeMs],
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [continuousPositionAnalysis, setContinuousPositionAnalysis] = useState(false);
  const [selectedRank, setSelectedRank] = useState(1);
  const displaySettings = useDisplaySettings().settings;
  const showLadder = displaySettings.exponentLadder;
  const look = timelineLook(displaySettings);
  const branchFinished = !onGame && isGameOver(position);
  const branchState: EngineAnalysisState = !engineReady
    ? { status: "unavailable" }
    : branchFinished
      ? { status: "terminal" }
      : following && continuousPositionAnalysis
        ? AWAITING_SEARCH
        : branchEngine.state;
  const selectedPoint = onGame ? visibleAnalysisPointAt(analysis.state, ply) : null;
  const selectedReport = onGame
    ? selectedPoint?.kind === "search"
      ? selectedPoint.report
      : null
    : visibleEngineReport(branchState);
  const analysisProgress = analysis.state.status === "analyzing" ? analysis.state.progress : null;
  const gameEvaluations = evaluationsThrough(analysis.state.points, gameFinalPly).map(
    (evaluation, at) =>
      at === analysisProgress?.ply ? analysisProgress.report.evaluationHalfPoints : evaluation,
  );
  // Along a branch, the game's evaluations hold up to where it leaves the game.
  const engineEvaluations = Array.from({ length: finalPly + 1 }, (_unused, at) =>
    at <= lineGamePly ? (gameEvaluations[at] ?? null) : (branchEngine.evaluations[at] ?? null),
  );
  const hasEngineEvaluations =
    engineReady &&
    (analysisProgress !== null ||
      analysis.state.points.some((point) => point?.kind === "search") ||
      branchEngine.evaluations.some((evaluation) => evaluation !== null));
  const visibleSelectedRank =
    selectedReport === null ? selectedRank : candidateLineAt(selectedReport, selectedRank).rank;
  const candidateGroups = candidatePlacementGroups(selectedReport);
  const rootPlayer = sideToMove(position);
  const currentPositionIsTerminal = onGame && boardFull && ply === gameFinalPly;
  const engineControls = replayAnalysisCardControls({
    state: analysis.state,
    continuousPositionAnalysis,
    settings,
    settingsOpen,
    onSettingsSave: saveSettings,
    onSettingsOpenChange(open) {
      setSettingsOpen(open);
    },
    onTogglePositionAnalysis() {
      if (continuousPositionAnalysis) {
        setContinuousPositionAnalysis(false);
        cancelReplayAnalysis();
        cancelBranch();
      } else {
        setContinuousPositionAnalysis(true);
      }
    },
    onAnalyzeGame() {
      setContinuousPositionAnalysis(false);
      cancelBranch();
      analysis.analyzeGame(positionAnalysisSettings(settings.gameAnalysisTimeMs));
    },
    onCancel: analysis.cancel,
  });

  usePlyNavigationKeys({
    ply,
    finalPly,
    onSeek: explore.seek,
    branches: { available: hasAlternatives, onSwitch: explore.switchBranch },
  });

  useEffect(() => {
    // Each search restarts the engine Worker, so a line being played out is
    // searched only where it ends.
    if (!engineReady || !continuousPositionAnalysis || following) {
      return;
    }
    if (onGame) {
      cancelBranch();
      if (currentPositionIsTerminal) {
        cancelReplayAnalysis();
        return;
      }
      analyzeReplayPosition(ply, livePositionSettings);
      return;
    }
    cancelReplayAnalysis();
    if (branchFinished) {
      cancelBranch();
      return;
    }
    analyzeBranch(livePositionSettings);
  }, [
    analyzeBranch,
    analyzeReplayPosition,
    branchFinished,
    cancelBranch,
    cancelReplayAnalysis,
    continuousPositionAnalysis,
    currentPositionIsTerminal,
    engineReady,
    following,
    livePositionSettings,
    onGame,
    ply,
  ]);

  const winnerName =
    game.outcome.winner === 1 ? game.players.playerOne.username : game.players.playerTwo.username;
  const loserName =
    game.outcome.winner === 1 ? game.players.playerTwo.username : game.players.playerOne.username;

  const remaining = onGame ? remainingAtPly(game, ply, gameFinalPly) : null;
  const moveTimesMs = game.clockHistory?.moves.map((move) => move.elapsedMs) ?? null;

  const finalMargin = boardFull
    ? `by ${formatHalfPoints(finalMarginHalfPoints)}`
    : game.outcome.reason === "timeout"
      ? "on time"
      : "by resignation";

  return (
    <div className={TWO_UP}>
      <div className={STACK}>
        <div>
          <p className={EYEBROW}>A finished game</p>
          {game.outcome.winner === null ? (
            <h1 className={H_XL}>
              <PlayerLink username={game.players.playerOne.username} className="text-pen-1-text" />{" "}
              <span className="text-ink-3">drew with</span>{" "}
              <PlayerLink username={game.players.playerTwo.username} className="text-pen-2-text" />
            </h1>
          ) : (
            <h1 className={H_XL}>
              <PlayerLink
                username={winnerName}
                className={game.outcome.winner === 1 ? "text-pen-1-text" : "text-pen-2-text"}
              />{" "}
              <span className="text-ink-3">beat</span>{" "}
              <PlayerLink
                username={loserName}
                className={game.outcome.winner === 1 ? "text-pen-2-text" : "text-pen-1-text"}
              />{" "}
              <span className="text-ink-3">{finalMargin}</span>
            </h1>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Chip tone={game.rated ? "player-1" : "neutral"}>
              {game.rated ? "Rated" : "Casual"}
            </Chip>
            <Chip>
              {boardFull
                ? "Board full"
                : game.outcome.reason === "timeout"
                  ? "Timeout"
                  : "Resigned"}
            </Chip>
            <Chip>{formatTimeControl(game.timeControl)}</Chip>
            {isStandardVariant(variant) ? null : <VariantChip variant={variant} />}
          </div>
        </div>

        <section className={CARD} aria-labelledby="replay-board-title">
          <h2 id="replay-board-title" className="sr-only">
            The board at the position being read
          </h2>

          <AnalysisBoard
            game={position}
            candidateGroups={candidateGroups}
            selectedRank={visibleSelectedRank}
            onPlay={explore.play}
          />
          {/* One line under the board, in place of the hint, so entering a
              branch never moves the squares under the pointer. */}
          {onGame ? (
            isGameOver(position) ? null : (
              <p className={HINT}>
                Play a move to explore from here. The game itself stays as it was played.
              </p>
            )
          ) : (
            <p role="status" className={`${HINT} flex flex-wrap items-baseline gap-x-2`}>
              <span>Exploring a line off the game, from move {gamePly + 1}.</span>
              <button
                type="button"
                onClick={() => {
                  // To the game's end, then back along it to where the line left.
                  explore.goTo(game.moves);
                  explore.seek(gamePly);
                }}
                className="cursor-pointer font-semibold text-pen-1-text underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pen-1"
              >
                Back to the game
              </button>
            </p>
          )}

          <div
            role="group"
            aria-label="Evaluation timeline"
            className="mt-4 border-t border-line pt-4"
          >
            <Scrubber
              progression={script.progression}
              ply={ply}
              finalPly={finalPly}
              boardFull={finalPly === cellCount(variant.boardSize)}
              completeScoreTimeline
              onSeek={explore.seek}
              look={look}
              {...(hasEngineEvaluations
                ? {
                    timeline: (
                      <EngineEvaluationStrip
                        evaluations={engineEvaluations}
                        currentPly={ply}
                        finalPly={finalPly}
                        axisFinalPly={finalPly}
                        look={look}
                      />
                    ),
                    positionValueText: engineEvaluationValueText(engineEvaluations, ply, finalPly),
                  }
                : {})}
            />
          </div>
        </section>

        {showLadder ? <ExponentLadder board={frame.board} /> : null}
      </div>

      <div className={STACK}>
        {onGame ? (
          <GameAnalysisPanel
            state={analysis.state}
            ply={ply}
            rootPlayer={rootPlayer}
            rootGame={position}
            selectedRank={visibleSelectedRank}
            onSelectLine={setSelectedRank}
            onPlayLine={explore.followLine}
            controls={engineControls}
          />
        ) : (
          <AnalysisReadout
            state={branchState}
            rootPlayer={rootPlayer}
            rootGame={position}
            selectedRank={visibleSelectedRank}
            onSelectLine={setSelectedRank}
            onPlayLine={explore.followLine}
            controls={engineControls}
          />
        )}
        <ScorePanel
          titleId="replay-readout-title"
          scores={frame.scores}
          handicapHalfPoints={variant.handicapHalfPoints}
          nameOne={<PlayerLink username={game.players.playerOne.username} />}
          nameTwo={<PlayerLink username={game.players.playerTwo.username} />}
          {...(remaining === null
            ? {}
            : {
                clockOne: formatClock(remaining.playerOne),
                clockTwo: formatClock(remaining.playerTwo),
              })}
        />

        <MoveTreeCard
          tree={tree}
          path={path}
          onGoTo={explore.goTo}
          onRemove={explore.remove}
          onPromote={explore.promote}
          onClear={explore.clear}
          emptyMessage="No moves were played in this game. Play one on the board to explore."
          clearPrompt="Remove every line you added? The game itself stays."
        />
        <MoveHistory
          moves={game.moves.slice(0, gamePly)}
          {...(moveTimesMs === null ? {} : { moveTimesMs })}
          clockGraph={
            clockTrace === null ? null : (
              <ClockGraph
                trace={clockTrace}
                throughPly={gamePly}
                axisEndPly={clockTraceEnd(clockTrace)}
              />
            )
          }
        />

        <div className="flex flex-wrap items-center gap-2">
          <LinkButton to={playerPath(game.players.playerOne.username)} variant="quiet" size="sm">
            {game.players.playerOne.username}&rsquo;s games
          </LinkButton>
        </div>
      </div>
    </div>
  );
}

/** Uses configured, per-move, or final stopped balances for the selected ply. */
function remainingAtPly(
  game: GameReplay,
  ply: number,
  finalPly: number,
): { readonly playerOne: number; readonly playerTwo: number } | null {
  if (game.timeControl.kind === "untimed" || game.clockHistory === null) {
    return null;
  }
  if (ply === finalPly) {
    return game.clockHistory.final.remainingMs;
  }
  if (ply === 0) {
    return { playerOne: game.timeControl.initialMs, playerTwo: game.timeControl.initialMs };
  }
  return game.clockHistory.moves[ply - 1]?.remainingMs ?? null;
}

function Missing({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="py-12">
      <div className={`${CARD} mx-auto max-w-md`}>
        <h1 className={H_LG}>{title}</h1>
        <p className={NOTE}>{detail}</p>
        <LinkButton to={HOME_PATH} variant="primary" className="mt-4">
          Back to the start
        </LinkButton>
      </div>
    </div>
  );
}
