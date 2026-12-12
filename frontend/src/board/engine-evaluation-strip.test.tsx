import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  engineEvaluationValueText,
  formatEngineLoss,
  formatEngineValue,
  terminalValue,
  winRateLead,
  winShare,
} from "./engine-evaluation.ts";
import { EngineEvaluationStrip } from "./engine-evaluation-strip.tsx";
import { DEFAULT_TIMELINE_LOOK } from "./timeline-chart.ts";

describe("win rates", () => {
  it("shows the leading side's chance in at most two digits, unless the win is certain", () => {
    expect(winRateLead(0.62)).toBeCloseTo(12);
    expect(formatEngineValue(winRateLead(0.62), "winRate")).toBe("62%");
    expect(formatEngineValue(winRateLead(0.38), "winRate")).toBe("62%");
    expect(winShare(winRateLead(0.998))).toBe(99);
    expect(winShare(winRateLead(1))).toBe(100);
    expect(winShare(0)).toBe(50);
    expect(formatEngineLoss(3.6, "winRate")).toBe("4%");
    expect(formatEngineLoss(3, "halfPoints")).toBe("1½");
  });

  it("calls a finished game a certain win, loss or draw", () => {
    expect(terminalValue(5, "winRate")).toBe(50);
    expect(terminalValue(-1, "winRate")).toBe(-50);
    expect(terminalValue(0, "winRate")).toBe(0);
    expect(terminalValue(-1, "halfPoints")).toBe(-1);
  });
});

describe("EngineEvaluationStrip", () => {
  it("draws win rates on a fixed scale from a sure win for each side", () => {
    render(
      <EngineEvaluationStrip
        evaluations={[12, -30]}
        unit="winRate"
        currentPly={1}
        finalPly={1}
        axisFinalPly={1}
      />,
    );

    const strip = screen.getByRole("img");
    expect(strip).toHaveAccessibleName(/engine win rate 80% for orange/u);
    // The axis: the leader's chance, from Player 1's sure win down to Player 2's.
    expect(strip).toHaveTextContent("100755075100");
  });

  it("describes the selected evaluation and partial whole-game progress", () => {
    render(
      <EngineEvaluationStrip
        evaluations={[1, -3, null]}
        currentPly={1}
        finalPly={2}
        axisFinalPly={2}
        look={{ ...DEFAULT_TIMELINE_LOOK, chart: "bars" }}
      />,
    );

    const strip = screen.getByRole("img");
    expect(strip).toHaveAccessibleName(/engine evaluation −1½, advantage orange/u);
    expect(strip).toHaveAccessibleName(/2 of 3 positions analyzed/u);
    expect(strip.querySelectorAll(".lead-bar")).toHaveLength(2);
  });

  it("draws a point for each analyzed position as a line, under the same label", () => {
    const { container } = render(
      <EngineEvaluationStrip
        evaluations={[1, -3, null, 0]}
        currentPly={1}
        finalPly={3}
        axisFinalPly={5}
      />,
    );

    const strip = screen.getByRole("img");
    expect(strip).toHaveAccessibleName(/engine evaluation −1½, advantage orange/u);
    const points = [...container.querySelectorAll("[data-ply]")].map((point) =>
      point.getAttribute("data-ply"),
    );
    expect(points).toEqual(["0", "1", "3"]);
    // The unanalyzed position breaks the line in two.
    expect(container.querySelectorAll("polyline")).toHaveLength(2);
  });

  it("distinguishes an even result from a position that has not been analyzed", () => {
    expect(engineEvaluationValueText([0, null], 0, 1)).toContain("evaluation 0, an even position");
    expect(engineEvaluationValueText([0, null], 1, 1)).toContain("engine evaluation not available");
  });
});
