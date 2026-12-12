import type { CSSProperties, ReactNode } from "react";

import { formatHalfPoints } from "./half-points.ts";
import type { TimelineLook } from "./timeline-chart.ts";
import { depthOf, type TimelineScale } from "./timeline-scale.ts";

/**
 * A strip under the board: the scale's numbers, then the plot, whose children
 * draw inside its padding. Player 1's values are blue and Player 2's orange,
 * and a solid line marks zero when the scale reaches it.
 */
export function TimelineFrame({
  label,
  look,
  scale,
  children,
}: {
  /** The strip's one accessible description. */
  readonly label: string;
  readonly look: TimelineLook;
  readonly scale: TimelineScale;
  readonly children: ReactNode;
}) {
  const showsZero = Math.min(scale.low, scale.high) <= 0 && Math.max(scale.low, scale.high) >= 0;

  return (
    <div role="img" aria-label={label} className="flex h-30 gap-1">
      {/* The numbers and the gap after them take the 2.25rem plotSpan skips. */}
      {look.axis ? (
        <div aria-hidden="true" className="num relative w-8 shrink-0 text-sm leading-none">
          {scale.ticks.map((value) => (
            <span
              key={value}
              className={`absolute right-0 -translate-y-1/2 ${
                value > 0 ? "text-pen-1-text" : value < 0 ? "text-pen-2-text" : "text-ink-3"
              }`}
              style={{ top: heightOf(value, scale) }}
            >
              {(scale.formatTick ?? formatHalfPoints)(value)}
            </span>
          ))}
        </div>
      ) : null}
      <div className="relative min-w-0 flex-1 rounded-sm bg-sunken">
        {look.gridlines
          ? scale.ticks
              .filter((value) => value !== 0)
              .map((value) => (
                <span
                  key={value}
                  aria-hidden="true"
                  className="absolute inset-x-1 border-t border-dotted border-line opacity-60"
                  style={{ top: heightOf(value, scale) }}
                />
              ))
          : null}
        {showsZero ? (
          <span
            aria-hidden="true"
            className="absolute inset-x-1 h-px bg-line"
            style={{ top: heightOf(0, scale) }}
          />
        ) : null}
        {/* A control laid over the strip takes every click, on a dot or not. */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-1 inset-y-2">
          {children}
        </div>
      </div>
    </div>
  );
}

/** Where a value sits down the plot, inside its padding, as a CSS length. */
function heightOf(halfPoints: number, scale: TimelineScale): string {
  return `calc(0.5rem + ${String(depthOf(halfPoints, scale))} * (100% - 1rem))`;
}

/** The least length a bar is drawn at, as a share of the plot, so a small lead still shows. */
const SHORTEST_BAR = 0.04;

/**
 * One ply's bar, from zero to its value: blue for Player 1 and orange for
 * Player 2, up for whichever side the scale puts on top. A level ply has none.
 * Its scale must take zero in.
 */
export function TimelineBar({
  value,
  scale,
}: {
  readonly value: number;
  readonly scale: TimelineScale;
}) {
  if (value === 0) {
    return null;
  }
  const zero = depthOf(0, scale);
  const depth = depthOf(value, scale);
  const up = depth < zero;
  const length = Math.max(SHORTEST_BAR, Math.abs(depth - zero));
  const top = up ? zero - length : zero;

  return (
    <span
      className={`lead-bar absolute inset-x-0 ${up ? "rounded-t-[1px]" : "rounded-b-[1px]"} ${
        value > 0 ? "bg-pen-1" : "bg-pen-2"
      }`}
      style={
        {
          "--lead-top": `${String(top * 100)}%`,
          "--lead-height": `${String(length * 100)}%`,
        } as CSSProperties
      }
    />
  );
}
