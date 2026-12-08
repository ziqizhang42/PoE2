import { describe, expect, it } from "vitest";

import { timelineScale } from "./timeline-scale.ts";

describe("timelineScale", () => {
  it.each([
    // [peak in half-points, scale maximum in points, step in points]
    [0, 2, 1],
    [1, 2, 1],
    [4, 2, 1],
    [5, 4, 2],
    [22, 12, 6],
    [24, 12, 6],
    [25, 16, 8],
    [33, 20, 10],
    [161, 100, 50],
    [-22, 12, 6],
  ])(
    "fits a peak of %d half-points in a scale to %d points, marked every %d",
    (peak, max, step) => {
      expect(timelineScale(peak)).toEqual({
        maxHalfPoints: max * 2,
        ticksHalfPoints: [step * 2, max * 2],
      });
    },
  );

  it("falls back to the smallest scale for a peak that is not a number", () => {
    expect(timelineScale(Number.NaN).maxHalfPoints).toBe(4);
  });
});
