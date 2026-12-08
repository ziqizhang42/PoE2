import { describe, expect, it } from "vitest";

import { depthOf, timelineScale } from "./timeline-scale.ts";

const LINE = { withZero: false };
const BARS = { withZero: true };

describe("timelineScale", () => {
  it("zooms a line that stays on one side onto the span it covers", () => {
    // +1 to +2½ points, in half-points.
    expect(timelineScale([2, 3, 5, 4, 3], LINE)).toEqual({ low: 2, high: 5, ticks: [5, 4, 3, 2] });
  });

  it("takes zero in for bars, which measure from it", () => {
    expect(timelineScale([2, 3, 5, 4, 3], BARS)).toEqual({ low: 0, high: 6, ticks: [6, 4, 2, 0] });
    expect(timelineScale([-7, -3], BARS)).toEqual({ low: -8, high: 0, ticks: [0, -2, -4, -6, -8] });
  });

  it("keeps zero inside when the values cross it, wherever it falls", () => {
    // From Player 2 ahead by 11 to Player 1 ahead by 5.
    expect(timelineScale([-22, -4, 10], LINE)).toEqual({
      low: -30,
      high: 10,
      ticks: [10, 0, -10, -20, -30],
    });
  });

  it("cuts a scale into at most four round steps", () => {
    for (const values of [
      [0, 7],
      [-161, 3],
      [40, 41, 300],
      [1, 2, 3, 4, 5, 6, 7, 8, 9],
    ]) {
      const scale = timelineScale(values, LINE);
      expect(scale.ticks.length).toBeLessThanOrEqual(5);
      expect(scale.low).toBeLessThanOrEqual(Math.min(...values));
      expect(scale.high).toBeGreaterThanOrEqual(Math.max(...values));
    }
  });

  it("spans at least a point, so a flat line is not blown up", () => {
    expect(timelineScale([29, 29, 29], LINE)).toEqual({ low: 28, high: 30, ticks: [30, 29, 28] });
    expect(timelineScale([], BARS)).toEqual({ low: 0, high: 2, ticks: [2, 1, 0] });
  });

  it("places values down the plot from the top", () => {
    const scale = timelineScale([-22, -4, 10], LINE);
    expect(depthOf(10, scale)).toBe(0);
    expect(depthOf(0, scale)).toBe(0.25);
    expect(depthOf(-30, scale)).toBe(1);
  });
});
