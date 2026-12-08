import { useEffect, useId, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router";

import {
  cellCount,
  isGameOver,
  marginHalfPoints,
  scoreBoard,
  sideToMove,
  type Variant,
} from "@poe2/rules";

import { ANALYSIS_TITLE, useDocumentTitle } from "../../app/document-title.ts";
import { engineEvaluationValueText } from "../../board/engine-evaluation.ts";
import { ExponentLadder } from "../../board/exponent-ladder.tsx";
import { EngineEvaluationStrip } from "../../board/engine-evaluation-strip.tsx";
import { progression } from "../../board/progression.ts";
import { ScorePanel } from "../../board/score-panel.tsx";
import { Scrubber } from "../../board/scrubber.tsx";
import { usePlyNavigationKeys } from "../../board/use-ply-navigation-keys.ts";
import {
  CARD,
  EYEBROW,
  HINT,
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
import { positionAnalysisSettings } from "./analysis-settings.ts";
import { useEngineSettings } from "./engine-settings-context.ts";
import {
  candidateLineAt,
  candidatePlacementGroups,
  type EngineAnalysisState,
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
  // Held here, so the engine stays on across a change of board or handicap.
  const [engineOn, setEngineOn] = useState(false);

  // Each size keeps its own tree, and an engine result holds for one handicap,
  // so a link to other settings opens a fresh board rather than changing this one.
  return (
    <AnalysisRoom
      key={`${String(variant.boardSize)}/${String(variant.handicapHalfPoints)}`}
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
  const engineReady = engineSupports(variant);
  const engine = useEngineAnalysis(variant, path);
  const analyzePosition = engine.analyze;
  const cancelAnalysis = engine.cancel;
  const { settings, saveSettings } = useEngineSettings();
  const livePositionSettings = useMemo(
    () => positionAnalysisSettings(settings.liveAnalysisTimeMs, settings.candidateCount),
    [settings.candidateCount, settings.liveAnalysisTimeMs],
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [boardSettingsOpen, setBoardSettingsOpen] = useState(false);
  const boardSettingsId = useId();
  const [selectedRank, setSelectedRank] = useState(1);
  const displaySettings = useDisplaySettings().settings;
  const showLadder = displaySettings.exponentLadder;
  const look = timelineLook(displaySettings);
  // While a clicked line plays out, the search waits for its final position.
  const shownEngineState: EngineAnalysisState = !engineReady
    ? { status: "unavailable" }
    : finished
      ? { status: "terminal" }
      : control.following && continuousAnalysis
        ? AWAITING_SEARCH
        : engine.state;
  const report = visibleEngineReport(shownEngineState);
  const visibleSelectedRank =
    report === null ? selectedRank : candidateLineAt(report, selectedRank).rank;
  const candidateGroups = candidatePlacementGroups(report);
  const hasEngineEvaluations =
    engineReady && engine.evaluations.some((evaluation) => evaluation !== null);
  const engineEvaluations =
    finished && hasEngineEvaluations
      ? engine.evaluations.map((evaluation, ply) =>
          ply === game.moves.length
            ? marginHalfPoints(scoreBoard(game.board), variant.handicapHalfPoints)
            : evaluation,
        )
      : engine.evaluations;

  const chooseVariant = (next: Variant): void => {
    setBoardSettingsOpen(false);
    if (sameVariant(next, variant)) {
      return;
    }
    // Another size starts on its own empty board; another handicap keeps the position.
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
          <p className={EYEBROW}>Study room</p>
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
            title="That position link could not be read"
            detail={`${control.urlError} An empty board has been opened instead.`}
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
          />
          {finished ? (
            <p className={HINT}>The board is full. Go back a move to keep exploring.</p>
          ) : null}

          <div
            role="group"
            aria-label="Evaluation timeline"
            className="mt-4 border-t border-line pt-4"
          >
            <Scrubber
              progression={lineProgression}
              ply={currentPly}
              finalPly={finalPly}
              boardFull={finished}
              completeScoreTimeline
              onSeek={control.seek}
              look={look}
              {...(hasEngineEvaluations
                ? {
                    timeline: (
                      <EngineEvaluationStrip
                        evaluations={engineEvaluations}
                        currentPly={currentPly}
                        finalPly={finalPly}
                        axisFinalPly={finalPly}
                        look={look}
                      />
                    ),
                    positionValueText: engineEvaluationValueText(
                      engineEvaluations,
                      currentPly,
                      finalPly,
                    ),
                  }
                : {})}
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

        {showLadder ? <ExponentLadder board={game.board} /> : null}
      </div>

      <div className={STACK}>
        <AnalysisReadout
          state={shownEngineState}
          rootPlayer={player}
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
          scores={scoreBoard(game.board)}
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
          emptyMessage="Play a move on the board to start exploring. Every line you try is kept here."
          clearPrompt="Clear the board and every line saved here?"
        />
      </div>
    </div>
  );
}
