/** The most steps a scale is cut into, so its numbers stay legible. */
const MOST_STEPS = 4;

/** The narrowest span a scale covers, in half-points, so a flat line does not fill the strip. */
const NARROWEST_SPAN = 2;

/**
 * A strip's vertical scale, in half-points. Player 1's values usually rise
 * above zero; a flipped scale puts Player 2's on top.
 */
export interface TimelineScale {
  /** The value at the bottom of the plot. */
  readonly low: number;
  /** The value at the top of the plot; below `low` when the scale is flipped. */
  readonly high: number;
  /** The values the scale marks, from the top down, both ends included. */
  readonly ticks: readonly number[];
  /** How a tick is written; half points, as magnitudes, when left out. */
  readonly formatTick?: (value: number) => string;
}

/**
 * The tightest round scale that holds every value shown, so a line that stays
 * between +1 and +2½ fills the strip rather than hugging the middle. It counts
 * in even steps of half a point or a round number of points, at most four of
 * them, and covers at least one point. Bars measure from zero, so a scale for
 * them takes zero in; a line's takes it in only when the values reach it.
 */
export function timelineScale(
  values: readonly number[],
  { withZero }: { readonly withZero: boolean },
): TimelineScale {
  const shown = values.filter((value) => Number.isFinite(value));
  if (withZero || shown.length === 0) {
    shown.push(0);
  }
  let low = Math.min(...shown);
  let high = Math.max(...shown);
  if (high - low < NARROWEST_SPAN) {
    if (withZero && low === 0) {
      high = NARROWEST_SPAN;
    } else if (withZero && high === 0) {
      low = -NARROWEST_SPAN;
    } else {
      const middle = (low + high) / 2;
      low = middle - NARROWEST_SPAN / 2;
      high = middle + NARROWEST_SPAN / 2;
    }
  }

  // Half a point, then 1, 2, 3, 4, 5, 6 and 8 points at each power of ten.
  for (let power = 1; ; power *= 10) {
    for (const points of power === 1 ? [0.5, 1, 2, 3, 4, 5, 6, 8] : [1, 2, 3, 4, 5, 6, 8]) {
      const step = points * 2 * power;
      const bottom = Math.floor(low / step) * step;
      const top = Math.ceil(high / step) * step;
      const steps = (top - bottom) / step;
      if (steps <= MOST_STEPS) {
        return {
          low: bottom,
          high: top,
          ticks: Array.from({ length: steps + 1 }, (_unused, index) => top - index * step),
        };
      }
    }
  }
}

/** The same scale upside down, so Player 2's values rise above zero. */
export function flippedScale(scale: TimelineScale): TimelineScale {
  return { ...scale, low: scale.high, high: scale.low, ticks: [...scale.ticks].reverse() };
}

/** Whether the scale's top is Player 2's side. */
export function isFlipped(scale: TimelineScale): boolean {
  return scale.high < scale.low;
}

/** How far down the plot a value sits, from 0 at the top to 1 at the bottom, unclamped. */
export function depthOf(halfPoints: number, scale: TimelineScale): number {
  return (scale.high - halfPoints) / (scale.high - scale.low);
}
