import type { Player } from "@poe2/rules";

import { filesOf, gridColumns, gridRows, ranksOf } from "./board-model.ts";
import {
  candidateRankAt,
  DEFAULT_CANDIDATE_MARKS,
  type CandidateMarks,
  type CandidatePlacementGroup,
} from "./engine-candidate.ts";

const CORNER =
  "engine-candidate-rank num absolute top-[5px] right-[5px] flex size-5 items-center justify-center rounded-full border text-[10px] leading-none font-bold shadow-lift sm:size-6 sm:text-xs";

/** The size of a piece, centred where the piece would go. */
const GHOST =
  "engine-candidate-ghost num flex aspect-square w-[66%] items-center justify-center rounded-full text-sm leading-none font-bold sm:text-xl";

/** Numbered root-move markers; symmetric placements intentionally share a rank. */
export function EngineCandidateMarks({
  size,
  groups,
  selectedRank,
  rootPlayer,
  marks = DEFAULT_CANDIDATE_MARKS,
}: {
  readonly size: number;
  readonly groups: readonly CandidatePlacementGroup[];
  readonly selectedRank: number;
  readonly rootPlayer: Player;
  readonly marks?: CandidateMarks;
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
            const rank = candidateRankAt(groups, { row, col });
            return (
              <span
                key={col}
                className={`relative min-h-0 min-w-0 ${
                  marks === "ghost" ? "flex items-center justify-center" : ""
                }`}
              >
                {rank === null ? null : (
                  <span
                    data-engine-rank={rank}
                    data-root-player={rootPlayer}
                    data-selected={rank === selectedRank ? "true" : "false"}
                    data-marks={marks}
                    className={marks === "ghost" ? GHOST : CORNER}
                  >
                    {rank}
                  </span>
                )}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}
