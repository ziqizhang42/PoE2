import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { DEFAULT_TIMELINE_LOOK, plotSpan } from "./timeline-chart.ts";
import { TimelineBar, TimelineFrame } from "./timeline-frame.tsx";
import { timelineScale } from "./timeline-scale.ts";

/** From Player 2 ahead by 11 to Player 1 ahead by 5: a scale from −15 to +5. */
const CROSSING = timelineScale([-22, -4, 10], { withZero: false });

function marks(strip: HTMLElement): string[] {
  return [...strip.querySelectorAll(".num span")].map((mark) => mark.textContent);
}

describe("TimelineFrame", () => {
  it("numbers its scale from the top down, with a faint line at each mark but zero", () => {
    const { container } = render(
      <TimelineFrame label="A strip" look={DEFAULT_TIMELINE_LOOK} scale={CROSSING}>
        <span />
      </TimelineFrame>,
    );

    expect(marks(screen.getByRole("img", { name: "A strip" }))).toEqual([
      "5",
      "0",
      "5",
      "10",
      "15",
    ]);
    expect(container.querySelectorAll(".border-dotted")).toHaveLength(4);
    expect(container.querySelectorAll(".bg-line")).toHaveLength(1);
  });

  it("draws no zero line on a scale that does not reach zero", () => {
    const { container } = render(
      <TimelineFrame
        label="A strip"
        look={DEFAULT_TIMELINE_LOOK}
        scale={timelineScale([2, 3, 5], { withZero: false })}
      >
        <span />
      </TimelineFrame>,
    );

    expect(marks(screen.getByRole("img", { name: "A strip" }))).toEqual(["2.5", "2", "1.5", "1"]);
    expect(container.querySelectorAll(".bg-line")).toHaveLength(0);
  });

  it("leaves out the numbers and the lines when the look does", () => {
    const { container } = render(
      <TimelineFrame
        label="A strip"
        look={{ ...DEFAULT_TIMELINE_LOOK, axis: false, gridlines: false }}
        scale={CROSSING}
      >
        <span />
      </TimelineFrame>,
    );

    expect(screen.getByRole("img", { name: "A strip" }).textContent).toBe("");
    expect(container.querySelectorAll(".border-dotted")).toHaveLength(0);
  });

  it("starts a control laid over the plot past the numbers, when they show", () => {
    expect(plotSpan(DEFAULT_TIMELINE_LOOK)).toContain("left-9");
    expect(plotSpan({ ...DEFAULT_TIMELINE_LOOK, axis: false })).toContain("left-0");
  });
});

describe("TimelineBar", () => {
  const scale = timelineScale([6, -2], { withZero: true });

  function bar(value: number): HTMLElement | null {
    const { container } = render(<TimelineBar value={value} scale={scale} />);
    return container.querySelector(".lead-bar");
  }

  it("rises from zero for Player 1 and falls from it for Player 2", () => {
    // The scale runs from +3 down to −1 points, so zero is three quarters down.
    expect(bar(6)?.style.getPropertyValue("--lead-top")).toBe("0%");
    expect(bar(6)?.style.getPropertyValue("--lead-height")).toBe("75%");
    expect(bar(-2)?.style.getPropertyValue("--lead-top")).toBe("75%");
    expect(bar(-2)?.style.getPropertyValue("--lead-height")).toBe("25%");
    expect(bar(-2)).toHaveClass("bg-pen-2");
  });

  it("draws nothing for a level ply", () => {
    expect(bar(0)).toBeNull();
  });
});
