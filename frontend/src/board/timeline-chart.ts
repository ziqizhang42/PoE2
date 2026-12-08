/** How a strip under the board draws each ply: a bar per ply, or points joined by a line. */
export type TimelineChart = "bars" | "line";

export const TIMELINE_CHARTS: readonly TimelineChart[] = ["bars", "line"];

/** How the strips under the board draw, as the settings menu chooses. */
export interface TimelineLook {
  readonly chart: TimelineChart;
  /** The scale's numbers beside the strip. */
  readonly axis: boolean;
  /** Faint lines across the strip at the scale's numbers. */
  readonly gridlines: boolean;
  /** A dot on the line at every ply, not only the selected one. */
  readonly dots: boolean;
}

/**
 * The span of a strip's plot, for a control laid over the strip, such as a
 * scrubber's range input: past the scale's numbers when they show.
 */
export function plotSpan(look: TimelineLook): string {
  return look.axis ? "left-7 w-[calc(100%-1.75rem)]" : "left-0 w-full";
}

export const DEFAULT_TIMELINE_LOOK: TimelineLook = {
  chart: "line",
  axis: true,
  gridlines: true,
  dots: false,
};
