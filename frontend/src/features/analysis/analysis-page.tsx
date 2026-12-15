import { useEffect, useId, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router";

import {
  cellCount,
  isGameOver,
  marginHalfPoints,
  scoreBoard,
  sideToMove,
  variantBase,
  type Variant,
} from "@poe2/rules";

import { ANALYSIS_TITLE, useDocumentTitle } from "../../app/document-title.ts";
import { terminalValue } from "../../board/engine-evaluation.ts";
import { ExponentLadder } from "../../board/exponent-ladder.tsx";
import { progression } from "../../board/progression.ts";
import { ScorePanel } from "../../board/score-panel.tsx";
import { Scrubber } from "../../board/scrubber.tsx";
import { usePlyNavigationKeys } from "../../board/use-ply-navigation-keys.ts";
import {
  CARD,
  EYEBROW,
  ICON_BUTTON,
  ICON_BUTTON_IDLE,
  ICON_BUTTON_OPEN,
  STACK,
  TWO_UP,
} from "../../ui/classes.ts";
import { Chip } from "../../ui/chip.tsx";
import { SettingsIcon } from "../../ui/icons.tsx";
import { StatusNote } from "../../ui/status-note.tsx";
import { Switch } from "../../ui/switch.tsx";
import { useDisplaySettings } from "../display-settings/display-settings-context.ts";
import { timelineLook } from "../display-settings/display-settings.ts";
import { MoveTreeCard } from "../move-tree/move-tree-card.tsx";
import { gameAt, siblingPath } from "../move-tree/move-tree.ts";
import { VariantChip } from "../variant-chip.tsx";
import { formatVariant, sameVariant } from "../variant.ts";
import { AnalysisBoard } from "./analysis-board.tsx";
import { AnalysisControls } from "./analysis-controls.tsx";
import { AnalysisReadout } from "./analysis-readout.tsx";
import { BoardSettingsDialog } from "./board-settings-dialog.tsx";
import {
  analysisLimit,
  engineUnit,
  positionAnalysisSettings,
  requestedLineCount,
  searchLines,
  searchNet,
  shareFraction,
  viewerAtPly,
  viewerOf,
} from "./analysis-settings.ts";
import { useEngineSettings } from "./engine-settings-context.ts";
import {
  candidateLineAt,
  candidatePlacementGroups,
  engineStateLinesShown,
  type EngineAnalysisState,
  reportValue,
  visibleEngineReport,
} from "./engine-analysis.ts";
import { analysisPath, readAnalysisUrl } from "./analysis-url.ts";
import { engineSupports } from "./engine-support.ts";
import { useAnalysisTree } from "./use-analysis-tree.ts";
import { useEngineAnalysis } from "./use-engine-analysis.ts";

const AWAITING_SEARCH: EngineAnalysisState = {
  status: "analyzing",
  progress: null,
  previous: null,
  nodesPerSecond: null,
};

export function AnalysisPage() {
  useDocumentTitle(ANALYSIS_TITLE);
  const location = useLocation();
  const variant = readAnalysisUrl(location.search).variant;
  // Held here, so the engine stays on across a change of board, handicap or base.
  const [engineOn, setEngineOn] = useState(false);

  // Each size keeps its own tree, and an engine result holds for one handicap,
  // so a link to other settings opens a fresh board rather than changing this one.
  return (
    <AnalysisRoom
      key={`${String(variant.boardSize)}/${String(variant.handicapHalfPoints)}/${variantBase(variant)}`}
      variant={variant}
      engineOn={engineOn}
      onEngineOnChange={setEngineOn}
    />
  );
}

function AnalysisRoom(props: {
  readonly variant: Variant;
  readonly engineOn: boolean;
  readonly onEngineOnChange: (on: boolean) => void;
}) {
  const { engineOn: continuousAnalysis, onEngineOnChange: setContinuousAnalysis } = props;
  // Keyed on its settings, so they hold for as long as this is mounted.
  const [variant] = useState(props.variant);
  const navigate = useNavigate();
  const control = useAnalysisTree(variant);
  const { cursor, path, tree } = control;
  const line = cursor.line;
  const game = useMemo(() => gameAt(path, variant), [path, variant]);
  const lineProgression = useMemo(() => progression(line, variant), [line, variant]);
  const currentPly = cursor.ply;
  const finalPly = line.length;
  const hasAlternatives =
    siblingPath(tree, path, -1) !== null || siblingPath(tree, path, 1) !== null;
  const finished = isGameOver(game);
  const player = sideToMove(game);
  const base = variantBase(variant);
  const scores = useMemo(() => scoreBoard(game.board, base), [game.board, base]);
  const engineReady = engineSupports(variant);
  const engine = useEngineAnalysis(variant, path);
  const analyzePosition = engine.analyze;
  const cancelAnalysis = engine.cancel;
  const { settings, saveSettings } = useEngineSettings();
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
  const [boardSettingsOpen, setBoardSettingsOpen] = useState(false);
  const boardSettingsId = useId();
  const [selectedRank, setSelectedRank] = useState(1);
  const displaySettings = useDisplaySettings().settings;
  const showLadder = displaySettings.exponentLadder;
  const look = timelineLook(displaySettings);
  // Only the lines to show reach the list and the board.
  const engineLines = useMemo(
    () => engineStateLinesShown(engine.state, { count: shownCount, share }),
    [engine.state, shownCount, share],
  );
  // While a clicked line plays out, the search waits for its final position.
  const shownEngineState: EngineAnalysisState = !engineReady
    ? { status: "unavailable" }
    : finished
      ? { status: "terminal" }
      : control.following && continuousAnalysis
        ? AWAITING_SEARCH
        : engineLines;
  const report = visibleEngineReport(shownEngineState);
  const visibleSelectedRank =
    report === null ? selectedRank : candidateLineAt(report, selectedRank).rank;
  const candidateGroups = candidatePlacementGroups(report);
  const unit = engineUnit(settings.search, variant.boardSize);
  const viewer = viewerOf(settings.perspective, player);
  // Only the reports of the search chosen now, whose values are comparable.
  const searchedEvaluations = engine.reports.map((known) =>
    known === null ? null : reportValue(known, unit),
  );
  const hasEngineEvaluations =
    engineReady && searchedEvaluations.some((evaluation) => evaluation !== null);
  const engineEvaluations =
    finished && hasEngineEvaluations
      ? searchedEvaluations.map((evaluation, ply) =>
          ply === game.moves.length
            ? terminalValue(marginHalfPoints(scores, variant.handicapHalfPoints), unit)
            : evaluation,
        )
      : searchedEvaluations;

  const chooseVariant = (next: Variant): void => {
    setBoardSettingsOpen(false);
    if (sameVariant(next, variant)) {
      return;
    }
    // Another size starts on its own empty board; another handicap or base keeps the position.
    void navigate(analysisPath(next, next.boardSize === variant.boardSize ? path : []));
  };

  usePlyNavigationKeys({
    ply: currentPly,
    finalPly,
    onSeek: control.seek,
    branches: { available: hasAlternatives, onSwitch: control.switchBranch },
  });

  useEffect(() => {
    // Each search restarts the engine Worker, so one is spent only on the
    // position a played-out line ends on, not on every step to it.
    if (engineReady && continuousAnalysis && !finished && !control.following) {
      analyzePosition(livePositionSettings);
    }
  }, [
    analyzePosition,
    continuousAnalysis,
    control.following,
    engineReady,
    finished,
    livePositionSettings,
  ]);

  return (
    <div className={TWO_UP}>
      <div className={STACK}>
        <div>
          <p className={EYEBROW}>Analysis</p>
          <div className="mb-3 flex items-center gap-3">
            <h1 className="font-display text-xl font-medium tracking-tight sm:text-2xl">
              Analysis board
            </h1>
            <button
              type="button"
              aria-label="Board settings"
              aria-expanded={boardSettingsOpen}
              aria-controls={boardSettingsId}
              title={`Board settings: ${formatVariant(variant)}`}
              onClick={() => {
                setBoardSettingsOpen(!boardSettingsOpen);
              }}
              className={`${ICON_BUTTON} ${boardSettingsOpen ? ICON_BUTTON_OPEN : ICON_BUTTON_IDLE}`}
            >
              <SettingsIcon />
            </button>
          </div>
          {boardSettingsOpen ? (
            <BoardSettingsDialog
              dialogId={boardSettingsId}
              variant={variant}
              onSave={chooseVariant}
              onDismiss={() => {
                setBoardSettingsOpen(false);
              }}
            />
          ) : null}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Chip tone={finished ? "neutral" : player === 1 ? "player-1" : "player-2"}>
              {finished ? "Board full" : `Player ${String(player)} to move`}
            </Chip>
            <Chip>
              <span className="num">{game.moves.length}</span>&nbsp;/&nbsp;
              <span className="num">{cellCount(variant.boardSize)}</span>&nbsp;moves
            </Chip>
            <VariantChip variant={variant} />
          </div>
        </div>

        {control.urlError === null ? null : (
          <StatusNote
            tone="alarm"
            title="Invalid position link"
            detail={`${control.urlError} Showing an empty board.`}
            live="alert"
          />
        )}

        <section className={CARD} aria-labelledby="analysis-board-title">
          <h2 id="analysis-board-title" className="sr-only">
            Editable analysis position
          </h2>
          <AnalysisBoard
            game={game}
            candidateGroups={candidateGroups}
            selectedRank={visibleSelectedRank}
            onPlay={control.play}
            viewer={viewer}
          />

          <div
            role="group"
            aria-label="Evaluation timeline"
            className="mt-4 border-t border-line pt-4"
          >
            <Scrubber
              progression={lineProgression}
              moves={line}
              ply={currentPly}
              boardFull={finished}
              completeScoreTimeline
              evaluations={hasEngineEvaluations ? engineEvaluations : null}
              evaluationUnit={unit}
              evaluationViewerAt={(at) => viewerAtPly(settings.perspective, at)}
              onSeek={control.seek}
              look={look}
            />
          </div>

          <AnalysisControls
            ply={currentPly}
            nextMove={line[currentPly]}
            sharePath={analysisPath(variant, path)}
            onBack={() => {
              control.seek(currentPly - 1);
            }}
            onForward={() => {
              control.seek(currentPly + 1);
            }}
          />
        </section>

        {showLadder ? <ExponentLadder board={game.board} base={base} /> : null}
      </div>

      <div className={STACK}>
        <AnalysisReadout
          state={shownEngineState}
          // A state put in the engine's place is no search of its.
          motion={shownEngineState === engineLines ? engine.motion : null}
          rootPlayer={player}
          viewer={viewer}
          rootGame={game}
          selectedRank={visibleSelectedRank}
          onSelectLine={setSelectedRank}
          onPlayLine={control.followLine}
          controls={{
            settings,
            settingsOpen,
            toggle: (
              <Switch
                accessibleLabel="Engine"
                checked={continuousAnalysis && engineReady}
                disabled={!engineReady || engine.state.status === "unavailable"}
                onChange={(enabled) => {
                  setContinuousAnalysis(enabled);
                  if (!enabled) {
                    cancelAnalysis();
                  }
                }}
              />
            ),
            onSettingsSave: saveSettings,
            onSettingsOpenChange(open) {
              setSettingsOpen(open);
            },
          }}
        />
        <ScorePanel
          titleId="analysis-score-title"
          scores={scores}
          handicapHalfPoints={variant.handicapHalfPoints}
          nameOne="Player 1"
          nameTwo="Player 2"
          thinking={finished ? null : player}
        />
        <MoveTreeCard
          tree={tree}
          path={path}
          onGoTo={control.goTo}
          onRemove={control.remove}
          onPromote={control.promote}
          onClear={control.clear}
          emptyMessage="Play a move to start. Lines you try are saved here."
          clearPrompt="Clear the board and all lines?"
        />
      </div>
    </div>
  );
}
