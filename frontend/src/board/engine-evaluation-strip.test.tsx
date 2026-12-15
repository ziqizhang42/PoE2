import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  engineEvaluationValueText,
  formatEngineLoss,
  formatEngineValue,
  terminalValue,
  winChance,
  winRateLead,
} from "./engine-evaluation.ts";
import { EngineEvaluationStrip } from "./engine-evaluation-strip.tsx";
import { DEFAULT_TIMELINE_LOOK } from "./timeline-chart.ts";

describe("win rates", () => {
  it("shows the viewer's chance in at most two digits, unless the game is decided", () => {
    expect(winRateLead(0.62)).toBeCloseTo(12);
    expect(formatEngineValue(winRateLead(0.62), "winRate")).toBe("62%");
    expect(formatEngineValue(winRateLead(0.38), "winRate")).toBe("38%");
    expect(formatEngineValue(winRateLead(0.38), "winRate", 2)).toBe("62%");
    expect(winChance(winRateLead(0.998))).toBe(99);
    expect(winChance(winRateLead(0.003))).toBe(1);
    expect(winChance(winRateLead(1))).toBe(100);
    expect(winChance(winRateLead(1), 2)).toBe(0);
    expect(winChance(0, 2)).toBe(50);
    expect(formatEngineLoss(3.6, "winRate")).toBe("4%");
    expect(formatEngineLoss(3, "halfPoints")).toBe("1.5");
  });

  it("turns a margin round for Player 2", () => {
    expect(formatEngineValue(3, "halfPoints")).toBe("+1.5");
    expect(formatEngineValue(3, "halfPoints", 2)).toBe("−1.5");
    expect(formatEngineValue(0, "halfPoints", 2)).toBe("0");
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
    expect(strip).toHaveAccessibleName(/engine expected result 20% for blue/u);
    // The axis: Player 1's chance, from a sure win down to a sure loss.
    expect(strip).toHaveTextContent("1007550250");
    const [top, , even, , bottom] = screen.getAllByText(/^\d+$/u);
    expect(top).toHaveClass("text-pen-1-text");
    expect(even).toHaveClass("text-ink-3");
    expect(bottom).toHaveClass("text-pen-2-text");
  });

  it("keeps Player 1 on top for Player 2, and reads only the value for them", () => {
    const { container } = render(
      <EngineEvaluationStrip
        evaluations={[12, -30]}
        unit="winRate"
        viewer={2}
        currentPly={1}
        finalPly={1}
        axisFinalPly={1}
      />,
    );

    const strip = screen.getByRole("img");
    expect(strip).toHaveAccessibleName(/engine expected result 80% for orange/u);
    // The same axis, still Player 1's chance, and the same colours and drawing.
    expect(strip).toHaveTextContent("1007550250");
    const stops = [...container.querySelectorAll("stop")].map(
      (stop) => (stop as SVGStopElement).style.stopColor,
    );
    expect(stops).toEqual(["var(--pen-1)", "var(--pen-2)"]);
    expect(container.querySelector('[data-ply="1"]')).toHaveClass("bg-pen-2");
    const top = (ply: number): number =>
      Number.parseFloat(
        (container.querySelector(`[data-ply="${String(ply)}"]`) as HTMLElement).style.top,
      );
    expect(top(0)).toBeLessThan(50);
    expect(top(1)).toBeGreaterThan(50);
  });

  it("turns a margin's words round for Player 2, but not its bars", () => {
    const { container } = render(
      <EngineEvaluationStrip
        evaluations={[1, -3]}
        viewer={2}
        currentPly={1}
        finalPly={1}
        axisFinalPly={1}
        look={{ ...DEFAULT_TIMELINE_LOOK, chart: "bars" }}
      />,
    );

    expect(screen.getByRole("img")).toHaveAccessibleName(
      /engine evaluation \+1.5 for orange, advantage orange/u,
    );
    const [blue, orange] = [...container.querySelectorAll(".lead-bar")];
    expect(blue).toHaveClass("bg-pen-1", "rounded-t-[1px]");
    expect(orange).toHaveClass("bg-pen-2", "rounded-b-[1px]");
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
    expect(strip).toHaveAccessibleName(/engine evaluation −1.5, advantage orange/u);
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
    expect(strip).toHaveAccessibleName(/engine evaluation −1.5, advantage orange/u);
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
