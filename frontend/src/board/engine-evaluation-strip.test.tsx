import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { engineEvaluationValueText } from "./engine-evaluation.ts";
import { EngineEvaluationStrip } from "./engine-evaluation-strip.tsx";
import { DEFAULT_TIMELINE_LOOK } from "./timeline-chart.ts";

describe("EngineEvaluationStrip", () => {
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
        look={{ ...DEFAULT_TIMELINE_LOOK, dots: true }}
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
