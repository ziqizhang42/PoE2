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
  variantBase,
} from "@poe2/rules";

import { REPLAY_TITLE, useDocumentTitle } from "../../app/document-title.ts";
import { HOME_PATH, playerPath } from "../../app/routes.ts";
import { ExponentLadder } from "../../board/exponent-ladder.tsx";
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
import {
  analysisLimit,
  engineUnit,
  gameAnalysisLimit,
  positionAnalysisSettings,
  requestedLineCount,
  searchLines,
  searchNet,
  shareFraction,
  viewerAtPly,
  viewerOf,
} from "../analysis/analysis-settings.ts";
import { useEngineSettings } from "../analysis/engine-settings-context.ts";
import {
  candidateLineAt,
  candidatePlacementGroups,
  engineStateLinesShown,
  type EngineAnalysisState,
  reportValue,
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
  gameAnalysisLinesShown,
  visibleAnalysisPointAt,
  type GameAnalysisState,
} from "./game-analysis.ts";
import { GameAnalysisPanel } from "./game-analysis-panel.tsx";
import { replayAnalysisCardControls } from "./replay-analysis-controls.tsx";
import { useGameAnalysis } from "./use-game-analysis.ts";
import { replayMargin, type ReplayIdentity, type ReplayRecord } from "./replay-identity.ts";

export function ReplayPage() {
  useDocumentTitle(REPLAY_TITLE);
  const params = useParams();
  const gameId = params["gameId"] ?? "";
  const query = useGameReplay(gameId);

  if (query.isPending) {
    return <PagePending label="Loading game…" />;
  }

  if (query.isError) {
    return isNotFound(query.error) ? (
      <Missing title="Game not found" detail="Only finished games can be replayed." />
    ) : (
      <Missing title="Couldn't load the game" detail={query.error.message} />
    );
  }

  // Reset playback when navigating directly between records.
  return (
    <ReplayView key={query.data.id} game={query.data} identity={serverReplayIdentity(query.data)} />
  );
}

function serverReplayIdentity(game: GameReplay): ReplayIdentity {
  const { playerOne, playerTwo } = game.players;
  const winner = game.outcome.winner === 1 ? playerOne : playerTwo;
  const loser = game.outcome.winner === 1 ? playerTwo : playerOne;
  return {
    eyebrow: "Replay",
    headline:
      game.outcome.winner === null ? (
        <>
          <PlayerLink username={playerOne.username} className="text-pen-1-text" />{" "}
          <span className="text-ink-3">drew with</span>{" "}
          <PlayerLink username={playerTwo.username} className="text-pen-2-text" />
        </>
      ) : (
        <>
          <PlayerLink
            username={winner.username}
            className={game.outcome.winner === 1 ? "text-pen-1-text" : "text-pen-2-text"}
          />{" "}
          <span className="text-ink-3">beat</span>{" "}
          <PlayerLink
            username={loser.username}
            className={game.outcome.winner === 1 ? "text-pen-2-text" : "text-pen-1-text"}
          />{" "}
          <span className="text-ink-3">{replayMargin(game)}</span>
        </>
      ),
    stakes: game.rated
      ? { label: "Rated", tone: "player-1" }
      : { label: "Casual", tone: "neutral" },
    nameOne: <PlayerLink username={playerOne.username} />,
    nameTwo: <PlayerLink username={playerTwo.username} />,
    actions: (
      <LinkButton to={playerPath(playerOne.username)} variant="quiet" size="sm">
        {playerOne.username}&rsquo;s games
      </LinkButton>
    ),
  };
}

const AWAITING_SEARCH: EngineAnalysisState = {
  status: "analyzing",
  progress: null,
  previous: null,
  nodesPerSecond: null,
};

/**
 * A finished game to step through and analyze. `moveTimesMs` stands in for
 * the clock history's move times, for a game that kept them without clocks.
 */
export function ReplayView({
  game,
  identity,
  moveTimesMs: givenMoveTimesMs,
}: {
  readonly game: ReplayRecord;
  readonly identity: ReplayIdentity;
  readonly moveTimesMs?: readonly number[];
}) {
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
    () => scoreBoard(gameAt(game.moves, variant).board, variantBase(variant)),
    [game.moves, variant],
  );
  const finalMarginHalfPoints = marginHalfPoints(finalScores, variant.handicapHalfPoints);
  const engineReady = engineSupports(variant);
  const { settings, saveSettings } = useEngineSettings();
  const unit = engineUnit(settings.search, variant.boardSize);
  const gameAnalysis = useGameAnalysis({
    variant,
    search: settings.search,
    net: searchNet(settings),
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
  // The net and lines of the search in use; the other search's choices wait for it.
  const activeNet = searchNet(settings);
  const activeLines = searchLines(settings);
  // MCTS asks for every move and shows its count of them with its share, so neither searches again.
  const candidateCount = requestedLineCount(activeLines, variant.boardSize);
  const shownCount = activeLines.count;
  const share = activeLines.share === null ? null : shareFraction(activeLines.share);
  const livePositionSettings = useMemo(
    () =>
      positionAnalysisSettings(
        analysisLimit(
          settings.liveAnalysisBy,
          settings.liveAnalysisTimeMs,
          settings.liveAnalysisNodes,
        ),
        {
          candidateCount,
          search: settings.search,
          net: activeNet,
        },
      ),
    [
      candidateCount,
      settings.search,
      activeNet,
      settings.liveAnalysisBy,
      settings.liveAnalysisTimeMs,
      settings.liveAnalysisNodes,
    ],
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [continuousPositionAnalysis, setContinuousPositionAnalysis] = useState(false);
  const [selectedRank, setSelectedRank] = useState(1);
  const displaySettings = useDisplaySettings().settings;
  const showLadder = displaySettings.exponentLadder;
  const look = timelineLook(displaySettings);
  const branchFinished = !onGame && isGameOver(position);
  // Only the lines to show reach the list and the board.
  const branchLines = useMemo(
    () => engineStateLinesShown(branchEngine.state, { count: shownCount, share }),
    [branchEngine.state, shownCount, share],
  );
  // On the game too: a position's own search there asks MCTS for every move.
  const gameLines = useMemo(
    () => gameAnalysisLinesShown(gameAnalysis.state, { count: shownCount, share }),
    [gameAnalysis.state, shownCount, share],
  );
  const gameState = engineReady ? gameLines : analysisState;
  const branchState: EngineAnalysisState = !engineReady
    ? { status: "unavailable" }
    : branchFinished
      ? { status: "terminal" }
      : following && continuousPositionAnalysis
        ? AWAITING_SEARCH
        : branchLines;
  const selectedPoint = onGame ? visibleAnalysisPointAt(gameState, ply) : null;
  const selectedReport = onGame
    ? selectedPoint?.kind === "search"
      ? selectedPoint.report
      : null
    : visibleEngineReport(branchState);
  const analysisProgress = analysis.state.status === "analyzing" ? analysis.state.progress : null;
  const gameEvaluations = evaluationsThrough(analysis.state.points, gameFinalPly, unit).map(
    (evaluation, at) =>
      at === analysisProgress?.ply ? reportValue(analysisProgress.report, unit) : evaluation,
  );
  // Only the reports of the search chosen now, whose values are comparable.
  const branchEvaluations = branchEngine.reports.map((known) =>
    known === null ? null : reportValue(known, unit),
  );
  // Along a branch, the game's evaluations hold up to where it leaves the game.
  const engineEvaluations = Array.from({ length: finalPly + 1 }, (_unused, at) =>
    at <= lineGamePly ? (gameEvaluations[at] ?? null) : (branchEvaluations[at] ?? null),
  );
  const hasEngineEvaluations =
    engineReady &&
    (analysisProgress !== null ||
      analysis.state.points.some((point) => point?.kind === "search") ||
      branchEvaluations.some((evaluation) => evaluation !== null));
  const visibleSelectedRank =
    selectedReport === null ? selectedRank : candidateLineAt(selectedReport, selectedRank).rank;
  const candidateGroups = candidatePlacementGroups(selectedReport);
  const rootPlayer = sideToMove(position);
  const viewer = viewerOf(settings.perspective, rootPlayer);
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
      analysis.analyzeGame(
        positionAnalysisSettings(gameAnalysisLimit(settings), {
          search: settings.search,
          net: searchNet(settings),
        }),
      );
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

  const remaining = onGame ? remainingAtPly(game, ply, gameFinalPly) : null;
  const moveTimesMs =
    givenMoveTimesMs ?? game.clockHistory?.moves.map((move) => move.elapsedMs) ?? null;

  return (
    <div className={TWO_UP}>
      <div className={STACK}>
        <div>
          <p className={EYEBROW}>{identity.eyebrow}</p>
          <h1 className={H_XL}>{identity.headline}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <Chip tone={identity.stakes.tone}>{identity.stakes.label}</Chip>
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
            viewer={viewer}
          />
          {/* One line under the board, in place of the hint, so entering a
              branch never moves the squares under the pointer. */}
          {onGame ? (
            isGameOver(position) ? null : (
              <p className={HINT}>Play a move to explore other lines.</p>
            )
          ) : (
            <p role="status" className={`${HINT} flex flex-wrap items-baseline gap-x-2`}>
              <span>Exploring from move {gamePly + 1}.</span>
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
              moves={line}
              ply={ply}
              boardFull={finalPly === cellCount(variant.boardSize)}
              completeScoreTimeline
              evaluations={hasEngineEvaluations ? engineEvaluations : null}
              evaluationUnit={unit}
              evaluationViewerAt={(at) => viewerAtPly(settings.perspective, at)}
              onSeek={explore.seek}
              look={look}
            />
          </div>
        </section>

        {showLadder ? <ExponentLadder board={frame.board} base={variantBase(variant)} /> : null}
      </div>

      <div className={STACK}>
        {onGame ? (
          <GameAnalysisPanel
            state={gameState}
            unit={unit}
            viewer={viewer}
            ply={ply}
            rootPlayer={rootPlayer}
            rootGame={position}
            selectedRank={visibleSelectedRank}
            onSelectLine={setSelectedRank}
            onPlayLine={explore.followLine}
            controls={engineControls}
            motion={analysis.motion}
          />
        ) : (
          <AnalysisReadout
            state={branchState}
            // A state put in the engine's place is no search of its.
            motion={branchState === branchLines ? branchEngine.motion : null}
            rootPlayer={rootPlayer}
            viewer={viewer}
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
          nameOne={identity.nameOne}
          nameTwo={identity.nameTwo}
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
          emptyMessage="No moves in this game. Play one to explore."
          clearPrompt="Remove all the lines you added?"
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

        <div className="flex flex-wrap items-center gap-2">{identity.actions}</div>
      </div>
    </div>
  );
}

/** Uses configured, per-move, or final stopped balances for the selected ply. */
function remainingAtPly(
  game: ReplayRecord,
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
          Home
        </LinkButton>
      </div>
    </div>
  );
}
