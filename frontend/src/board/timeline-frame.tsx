import type { ReactNode } from "react";

import { formatHalfPoints } from "./half-points.ts";
import type { TimelineLook } from "./timeline-chart.ts";
import type { TimelineScale } from "./timeline-scale.ts";

/**
 * A strip under the board: the scale's numbers, then the plot, whose children
 * draw inside its padding. Values sit at their height on the scale, Player 1's
 * above the middle and Player 2's below it.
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
  const [step, max] = scale.ticksHalfPoints;
  const marks = [max, step, -step, -max];

  return (
    <div role="img" aria-label={label} className="flex h-24 gap-1">
      {/* The numbers and the gap after them take the 1.75rem plotSpan skips. */}
      {look.axis ? (
        <div aria-hidden="true" className="num relative w-6 shrink-0 text-[10px] leading-none">
          {[max, step, 0, -step, -max].map((value) => (
            <span
              key={value}
              className={`absolute right-0 -translate-y-1/2 ${
                value > 0 ? "text-pen-1-text" : value < 0 ? "text-pen-2-text" : "text-ink-3"
              }`}
              style={{ top: heightOf(value, scale) }}
            >
              {formatHalfPoints(value)}
            </span>
          ))}
        </div>
      ) : null}
      <div className="relative min-w-0 flex-1 rounded-sm bg-sunken">
        {look.gridlines
          ? marks.map((value) => (
              <span
                key={value}
                aria-hidden="true"
                className="absolute inset-x-1 border-t border-dotted border-line opacity-60"
                style={{ top: heightOf(value, scale) }}
              />
            ))
          : null}
        <span aria-hidden="true" className="absolute inset-x-1 top-1/2 h-px bg-line" />
        {/* A control laid over the strip takes every click, on a dot or not. */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-1">
          {children}
        </div>
      </div>
    </div>
  );
}

/** Where a value sits down the plot, inside its padding, as a CSS length. */
function heightOf(halfPoints: number, scale: TimelineScale): string {
  const share = 0.5 - halfPoints / (2 * scale.maxHalfPoints);
  return `calc(0.25rem + ${String(share)} * (100% - 0.5rem))`;
}
