import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { DEFAULT_TIMELINE_LOOK, plotSpan } from "./timeline-chart.ts";
import { TimelineFrame } from "./timeline-frame.tsx";
import { timelineScale } from "./timeline-scale.ts";

const SCALE_TO_12 = timelineScale(22);

describe("TimelineFrame", () => {
  it("numbers its scale from the top down, with a faint line at each mark", () => {
    const { container } = render(
      <TimelineFrame label="A strip" look={DEFAULT_TIMELINE_LOOK} scale={SCALE_TO_12}>
        <span />
      </TimelineFrame>,
    );

    const strip = screen.getByRole("img", { name: "A strip" });
    expect([...strip.querySelectorAll(".num span")].map((mark) => mark.textContent)).toEqual([
      "12",
      "6",
      "0",
      "6",
      "12",
    ]);
    expect(container.querySelectorAll(".border-dotted")).toHaveLength(4);
  });

  it("leaves out the numbers and the lines when the look does", () => {
    const { container } = render(
      <TimelineFrame
        label="A strip"
        look={{ ...DEFAULT_TIMELINE_LOOK, axis: false, gridlines: false }}
        scale={SCALE_TO_12}
      >
        <span />
      </TimelineFrame>,
    );

    expect(screen.getByRole("img", { name: "A strip" }).textContent).toBe("");
    expect(container.querySelectorAll(".border-dotted")).toHaveLength(0);
  });

  it("starts a control laid over the plot past the numbers, when they show", () => {
    expect(plotSpan(DEFAULT_TIMELINE_LOOK)).toContain("left-7");
    expect(plotSpan({ ...DEFAULT_TIMELINE_LOOK, axis: false })).toContain("left-0");
  });
});
