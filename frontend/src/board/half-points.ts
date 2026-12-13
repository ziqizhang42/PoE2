/** How a half point is written: "5½" as a fraction, or "5.5" as a decimal. */
export type HalfPointStyle = "fraction" | "decimal";

export const HALF_POINT_STYLES: readonly HalfPointStyle[] = ["fraction", "decimal"];

export const DEFAULT_HALF_POINT_STYLE: HalfPointStyle = "fraction";

let halfPointStyle: HalfPointStyle = DEFAULT_HALF_POINT_STYLE;

/**
 * Sets how every point written from now on shows a half. The display settings
 * set it, and the app renders again from its root when it changes, so the
 * points already on screen follow.
 */
export function setHalfPointStyle(style: HalfPointStyle): void {
  halfPointStyle = style;
}

/**
 * Half points keep the handicap exact, so under the standard base a margin is
 * never a fraction of one. Under another base it can be any fraction, which is
 * written to two places.
 */
export function formatHalfPoints(halfPoints: number): string {
  if (!Number.isInteger(halfPoints)) {
    return formatPoints(halfPoints / 2);
  }
  const whole = Math.floor(Math.abs(halfPoints) / 2);
  const half = Math.abs(halfPoints) % 2 === 1;

  if (!half) {
    return String(whole);
  }
  if (halfPointStyle === "decimal") {
    return `${String(whole)}.5`;
  }
  return whole === 0 ? "½" : `${String(whole)}½`;
}

/**
 * A score or lead in points, unsigned: "8" and "5½" (or "5.5") as ever, and "7.39" or
 * "2.25" under a base that makes fractions. One too small for two places,
 * but not nothing, is "<0.01".
 */
export function formatPoints(points: number): string {
  const magnitude = Math.abs(points);
  const rounded = Math.round(magnitude * 100) / 100;
  if (Number.isInteger(rounded * 2)) {
    return rounded === 0 && magnitude > 0 ? "<0.01" : formatHalfPoints(rounded * 2);
  }
  return rounded.toFixed(2).replace(/0$/u, "");
}

/**
 * What playing a square scores, small enough for the square: as ever under
 * the standard base, and to one place under one that makes fractions. A move
 * that joins lines can lose points under a small base, so it is signed.
 */
export function formatGain(points: number): string {
  const rounded = Math.round(points * 10) / 10;
  const magnitude = Math.abs(rounded);
  const text = Number.isInteger(magnitude * 2)
    ? formatHalfPoints(magnitude * 2)
    : magnitude.toFixed(1);
  return rounded < 0 ? `−${text}` : text;
}
