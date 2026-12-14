import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { parseSquare, type Square } from "@poe2/rules";

import { EngineCandidateMarks } from "./engine-candidate-marks.tsx";
import { candidateRankAt, type CandidatePlacementGroup } from "./engine-candidate.ts";

function square(notation: string): Square {
  const parsed = parseSquare(notation);
  if (parsed === null) {
    throw new RangeError(notation);
  }
  return parsed;
}

const GROUPS: readonly CandidatePlacementGroup[] = [
  { rank: 1, squares: [square("d4"), square("e4")], evaluationHalfPoints: 5 },
  { rank: 2, squares: [square("c3")], evaluationHalfPoints: -2 },
];

describe("EngineCandidateMarks", () => {
  it("puts one shared rank on every equivalent placement", () => {
    const view = render(
      <EngineCandidateMarks size={7} groups={GROUPS} selectedRank={2} rootPlayer={2} />,
    );

    expect(view.container.querySelectorAll('[data-engine-rank="1"]')).toHaveLength(2);
    expect(view.container.querySelectorAll('[data-engine-rank="2"]')).toHaveLength(1);
    expect(view.container.querySelector('[data-engine-rank="2"]')).toHaveAttribute(
      "data-selected",
      "true",
    );
    expect(view.container.querySelectorAll('[data-root-player="2"]')).toHaveLength(3);
  });

  it("draws a ghost piece when asked, keeping the rank and its colour", () => {
    const view = render(
      <EngineCandidateMarks
        size={7}
        groups={GROUPS}
        selectedRank={1}
        rootPlayer={1}
        marks="ghost"
      />,
    );

    const marks = view.container.querySelectorAll('[data-engine-rank="1"]');
    expect(marks).toHaveLength(2);
    for (const mark of marks) {
      expect(mark).toHaveClass("engine-candidate-ghost");
      expect(mark).not.toHaveClass("engine-candidate-rank");
      expect(mark).toHaveAttribute("data-selected", "true");
      expect(mark).toHaveTextContent("1");
    }
  });

  it("shows a ghost piece's evaluation instead of its rank, coloured for the side it favours", () => {
    const view = render(
      <EngineCandidateMarks
        size={7}
        groups={[...GROUPS, { rank: 3, squares: [square("a1")], evaluationHalfPoints: 0 }]}
        selectedRank={1}
        rootPlayer={1}
        marks="ghost"
        evaluations
      />,
    );

    const best = view.container.querySelectorAll('[data-engine-rank="1"]');
    expect(best).toHaveLength(2);
    expect(best[0]).toHaveTextContent("+2.5");
    expect(best[0]).toHaveClass("text-pen-1-text");
    expect(view.container.querySelector('[data-engine-rank="2"]')).toHaveTextContent("−1");
    expect(view.container.querySelector('[data-engine-rank="2"]')).toHaveClass("text-pen-2-text");
    expect(view.container.querySelector('[data-engine-rank="3"]')).toHaveTextContent("0");
    expect(view.container.querySelector('[data-engine-rank="3"]')).toHaveClass("text-ink");
  });

  it("shows an MCTS ghost's chance to win in two digits over its simulations", () => {
    const view = render(
      <EngineCandidateMarks
        size={7}
        groups={[
          {
            rank: 1,
            squares: [square("d4")],
            evaluationHalfPoints: 9,
            winRate: 0.62,
            visits: 850_000,
          },
          {
            rank: 2,
            squares: [square("c3")],
            evaluationHalfPoints: 2,
            winRate: 0.4,
            visits: 27_500,
          },
        ]}
        selectedRank={1}
        rootPlayer={1}
        marks="ghost"
        evaluations
      />,
    );

    const best = view.container.querySelector('[data-engine-rank="1"]');
    expect(best).toHaveTextContent("62850K");
    expect(best).toHaveClass("text-pen-1-text");
    const second = view.container.querySelector('[data-engine-rank="2"]');
    expect(second).toHaveTextContent("4027.5K");
    expect(second).toHaveClass("text-pen-2-text");
  });

  it("writes the evaluations for the viewer, keeping each player's colour", () => {
    const view = render(
      <EngineCandidateMarks
        size={7}
        groups={[
          { rank: 1, squares: [square("d4")], evaluationHalfPoints: -3 },
          {
            rank: 2,
            squares: [square("c3")],
            evaluationHalfPoints: 2,
            winRate: 0.62,
            visits: 850_000,
          },
        ]}
        selectedRank={1}
        rootPlayer={2}
        marks="ghost"
        evaluations
        viewer={2}
      />,
    );

    const margin = view.container.querySelector('[data-engine-rank="1"]');
    expect(margin).toHaveTextContent("+1.5");
    expect(margin).toHaveClass("text-pen-2-text");
    const winRate = view.container.querySelector('[data-engine-rank="2"]');
    expect(winRate).toHaveTextContent("38850K");
    expect(winRate).toHaveClass("text-pen-1-text");
  });

  it("keeps the rank in a corner badge, which has no room for an evaluation", () => {
    const view = render(
      <EngineCandidateMarks
        size={7}
        groups={GROUPS}
        selectedRank={1}
        rootPlayer={1}
        marks="corner"
        evaluations
      />,
    );

    expect(view.container.querySelector('[data-engine-rank="2"]')).toHaveTextContent("2");
    expect(view.container.querySelector("[data-evaluation]")).toBeNull();
  });

  it("finds a rank by physical square without merging unrelated groups", () => {
    expect(candidateRankAt(GROUPS, square("e4"))).toBe(1);
    expect(candidateRankAt(GROUPS, square("c3"))).toBe(2);
    expect(candidateRankAt(GROUPS, square("a1"))).toBeNull();
  });
});
