import type { Player } from "@poe2/rules";

import { filesOf, gridColumns, gridRows, ranksOf } from "./board-model.ts";
import {
  engineEvaluationToneClass,
  formatEngineValue,
  winChance,
  winRateLead,
} from "./engine-evaluation.ts";
import {
  candidateAt,
  DEFAULT_CANDIDATE_MARKS,
  type CandidateMarks,
  type CandidatePlacementGroup,
} from "./engine-candidate.ts";

const CORNER =
  "engine-candidate-rank num absolute top-[5px] right-[5px] flex size-5 items-center justify-center rounded-full border text-[10px] leading-none font-bold shadow-lift sm:size-6 sm:text-xs";

/** The size of a piece, centred where the piece would go. */
const GHOST =
  "engine-candidate-ghost num flex aspect-square w-[66%] items-center justify-center rounded-full leading-none font-bold";

/** A rank is one digit; an evaluation, such as −12½ or −12.5, needs room for four or five. */
const GHOST_RANK = "text-sm text-ink sm:text-xl";
const GHOST_EVALUATION = "text-[11px] tracking-tight sm:text-base";
/** A win rate's two digits, with the simulations small beneath them. */
const GHOST_WIN_RATE = "flex-col gap-px text-xs sm:text-lg";
const GHOST_SIMULATIONS = "text-[8px] font-medium text-ink-3 sm:text-[10px]";

const VISITS = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

/**
 * Numbered root-move markers; symmetric placements intentionally share a rank.
 * A ghost piece can show its line's evaluation instead of the rank, for
 * `viewer` and coloured for the player it favours: with MCTS, the viewer's
 * chance of winning in two digits, over the move's simulations.
 */
export function EngineCandidateMarks({
  size,
  groups,
  selectedRank,
  rootPlayer,
  marks = DEFAULT_CANDIDATE_MARKS,
  evaluations = false,
  viewer = 1,
}: {
  readonly size: number;
  readonly groups: readonly CandidatePlacementGroup[];
  readonly selectedRank: number;
  readonly rootPlayer: Player;
  readonly marks?: CandidateMarks;
  /** Whether a ghost piece shows its evaluation instead of its rank. */
  readonly evaluations?: boolean;
  /** Whose side the evaluations are written for. */
  readonly viewer?: Player;
}) {
  if (groups.length === 0) {
    return null;
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-[5px] z-5 grid"
      style={gridRows(size)}
    >
      {ranksOf(size).map((row) => (
        <div key={row} className="grid" style={gridColumns(size)}>
          {filesOf(size).map((col) => {
            const group = candidateAt(groups, { row, col });
            return (
              <span
                key={col}
                className={`relative min-h-0 min-w-0 ${
                  marks === "ghost" ? "flex items-center justify-center" : ""
                }`}
              >
                {group === null ? null : (
                  <CandidateMark
                    group={group}
                    selected={group.rank === selectedRank}
                    rootPlayer={rootPlayer}
                    marks={marks}
                    evaluations={evaluations}
                    viewer={viewer}
                  />
                )}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function CandidateMark({
  group,
  selected,
  rootPlayer,
  marks,
  evaluations,
  viewer,
}: {
  readonly group: CandidatePlacementGroup;
  readonly selected: boolean;
  readonly rootPlayer: Player;
  readonly marks: CandidateMarks;
  readonly evaluations: boolean;
  readonly viewer: Player;
}) {
  const valued = marks === "ghost" && evaluations;
  const shared = {
    "data-engine-rank": group.rank,
    "data-root-player": rootPlayer,
    "data-selected": selected ? "true" : "false",
    "data-marks": marks,
  };

  if (marks === "corner") {
    return (
      <span {...shared} className={CORNER}>
        {group.rank}
      </span>
    );
  }
  // MCTS's net gives a move a chance of winning and no margin at all.
  if (valued && group.winRate !== undefined) {
    const lead = winRateLead(group.winRate);
    return (
      <span
        {...shared}
        data-win-rate={group.winRate}
        className={`${GHOST} ${GHOST_WIN_RATE} ${engineEvaluationToneClass(lead)}`}
      >
        <span>{winChance(lead, viewer)}</span>
        {group.visits === undefined ? null : (
          <span className={GHOST_SIMULATIONS}>{VISITS.format(group.visits)}</span>
        )}
      </span>
    );
  }
  const evaluation = valued ? (group.evaluationHalfPoints ?? null) : null;
  if (evaluation === null) {
    return (
      <span {...shared} className={`${GHOST} ${GHOST_RANK}`}>
        {group.rank}
      </span>
    );
  }
  return (
    <span
      {...shared}
      data-evaluation={evaluation}
      className={`${GHOST} ${GHOST_EVALUATION} ${engineEvaluationToneClass(evaluation)}`}
    >
      {formatEngineValue(evaluation, "halfPoints", viewer)}
    </span>
  );
}
