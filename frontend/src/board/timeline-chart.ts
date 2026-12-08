/** How a strip under the board draws each ply: a bar per ply, or points joined by a line. */
export type TimelineChart = "bars" | "line";

export const TIMELINE_CHARTS: readonly TimelineChart[] = ["bars", "line"];
