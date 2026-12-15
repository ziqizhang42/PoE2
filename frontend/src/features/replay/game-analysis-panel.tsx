import type { Game, Player, Square } from "@poe2/rules";

import {
  engineEvaluationToneClass,
  formatEngineValue,
  terminalValue,
  type EngineUnit,
} from "../../board/engine-evaluation.ts";
import { NOTE } from "../../ui/classes.ts";
import {
  DrawShares,
  EngineReport,
  SearchingNote,
  ValueFor,
} from "../analysis/analysis-readout.tsx";
import type { SearchMotion } from "../analysis/search-motion.ts";
import {
  ENGINE_UNSUPPORTED_MESSAGE,
  engineUnsupportedMessage,
} from "../analysis/engine-support.ts";
import {
  EngineAnalysisCard,
  type EngineAnalysisCardControls,
} from "../analysis/engine-analysis-card.tsx";
import { type GameAnalysisState, visibleAnalysisPointAt } from "./game-analysis.ts";

export function GameAnalysisPanel({
  state,
  ply,
  rootPlayer,
  rootGame,
  selectedRank,
  onSelectLine,
  onPlayLine,
  controls,
  motion = null,
  unit = "halfPoints",
  viewer = 1,
}: {
  readonly state: GameAnalysisState;
  /** The search under way, or how the last one ended, for the progress bar. */
  readonly motion?: SearchMotion | null;
  readonly ply: number;
  /** What a finished game's value is shown in: its margin, or a certain win. */
  readonly unit?: EngineUnit;
  /** Whose side the values are written for. */
  readonly viewer?: Player;
  readonly rootPlayer: Player;
  /** The position at `ply`; with it, hovering a line's move previews its board. */
  readonly rootGame?: Game;
  readonly selectedRank: number;
  readonly onSelectLine: (rank: number) => void;
  /** Plays a line onto the board through the clicked move. */
  readonly onPlayLine?: (moves: readonly Square[], through: number) => void;
  readonly controls?: EngineAnalysisCardControls | undefined;
}) {
  const point = visibleAnalysisPointAt(state, ply);
  const emptyMessage = point === null ? emptyPositionMessage(state, ply) : null;
  const showingActiveProgress =
    state.status === "analyzing" && state.progress !== null && state.progress.ply === ply;
  // Whether the shown position is the one being searched, or was the last searched.
  const searchedHere =
    (state.status === "analyzing" || state.status === "loading") &&
    (state.activity.kind === "position" ? state.activity.ply === ply : showingActiveProgress);

  return (
    <EngineAnalysisCard
      titleId="replay-analysis-title"
      controls={controls}
      motion={motion}
      tone={rootPlayer}
    >
      <div aria-live="polite" aria-atomic="true">
        {state.status === "unavailable" ? (
          <p className={NOTE}>
            {rootGame === undefined
              ? ENGINE_UNSUPPORTED_MESSAGE
              : engineUnsupportedMessage(rootGame.variant)}
          </p>
        ) : (
          <>
            {state.status === "error" ? (
              <p role="alert" className="mb-3 text-xs leading-relaxed text-pen-2-text">
                {state.message}
              </p>
            ) : null}

            {point === null ? (
              emptyMessage === null ? null : searchedHere ? (
                <SearchingNote live>{emptyMessage}</SearchingNote>
              ) : (
                <p className={NOTE}>{emptyMessage}</p>
              )
            ) : point.kind === "terminal" ? (
              <TerminalEvaluation
                value={terminalValue(point.evaluationHalfPoints, unit)}
                unit={unit}
                viewer={viewer}
              />
            ) : (
              <EngineReport
                report={point.report}
                rootPlayer={rootPlayer}
                viewer={viewer}
                {...(rootGame === undefined ? {} : { rootGame })}
                selectedRank={selectedRank}
                live={searchedHere}
                onSelectLine={onSelectLine}
                {...(onPlayLine === undefined ? {} : { onPlayLine })}
                {...(showingActiveProgress ? { nodesPerSecond: state.nodesPerSecond } : {})}
              />
            )}
          </>
        )}
      </div>
    </EngineAnalysisCard>
  );
}

function TerminalEvaluation({
  value,
  unit,
  viewer,
}: {
  readonly value: number;
  readonly unit: EngineUnit;
  readonly viewer: Player;
}) {
  const mcts = unit === "winRate";
  return (
    <>
      <p
        className={`num text-2xl leading-none font-medium tracking-tight ${engineEvaluationToneClass(
          value,
        )}`}
      >
        {formatEngineValue(value, unit, viewer)}
        <ValueFor viewer={viewer} mcts={mcts} />
      </p>
      {/* A finished game is a sure win, draw or loss: its value is ±50 or 0 points over even. */}
      {mcts ? (
        <DrawShares winRate={0.5 + value / 100} drawRate={value === 0 ? 1 : 0} viewer={viewer} />
      ) : null}
    </>
  );
}

function emptyPositionMessage(state: GameAnalysisState, ply: number): string | null {
  if (state.status === "loading") {
    return "Loading engine…";
  }
  if (state.status === "analyzing") {
    if (state.activity.kind === "position" && state.activity.ply === ply) {
      return "Searching…";
    }
    return "Waiting to be analyzed…";
  }
  return null;
}
