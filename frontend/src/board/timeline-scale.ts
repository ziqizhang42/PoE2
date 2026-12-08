/** The steps a scale counts in, in points, repeated at each power of ten. */
const ROUND_STEPS = [1, 2, 3, 4, 5, 6, 8] as const;

/** A strip's vertical scale, the same on both sides of the middle, in half-points. */
export interface TimelineScale {
  /** The value drawn at the full height of either half. */
  readonly maxHalfPoints: number;
  /** The values marked on each side, from the middle out; the last is the maximum. */
  readonly ticksHalfPoints: readonly [number, number];
}

/**
 * The smallest round scale that holds the peak: two even steps a side, so a
 * peak of 11 points gets a scale to 12, marked at 6 and 12. The steps are
 * whole points, and the smallest scale runs to 2.
 */
export function timelineScale(peakHalfPoints: number): TimelineScale {
  const peakPoints = Number.isFinite(peakHalfPoints) ? Math.abs(peakHalfPoints) / 2 : 0;
  for (let power = 1; ; power *= 10) {
    for (const step of ROUND_STEPS) {
      const points = step * power;
      if (2 * points >= peakPoints) {
        return { maxHalfPoints: 4 * points, ticksHalfPoints: [2 * points, 4 * points] };
      }
    }
  }
}
