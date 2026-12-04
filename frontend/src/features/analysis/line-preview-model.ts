/** The position an engine line reaches, and where its hover preview sits. */

import type { Square, Variant } from "@poe2/rules";

import { finalPly, frameAt, replayScript, type ReplayFrame } from "../../board/replay-script.ts";

export interface LinePreviewPosition {
  readonly frame: ReplayFrame;
  /** The line's moves through the hovered one, in play order. */
  readonly lineMoves: readonly Square[];
}

/**
 * The board after the analyzed position plus the line's moves through
 * `index`. Null if that prefix does not exist or is not legal from `rootMoves`,
 * as when a report briefly outlives the position it was searched from.
 */
export function linePreviewPosition(
  variant: Variant,
  rootMoves: readonly Square[],
  principalVariation: readonly Square[],
  index: number,
): LinePreviewPosition | null {
  if (index < 0 || index >= principalVariation.length) {
    return null;
  }
  const lineMoves = principalVariation.slice(0, index + 1);
  try {
    const script = replayScript([...rootMoves, ...lineMoves], variant);
    return { frame: frameAt(script, finalPly(script)), lineMoves };
  } catch (error) {
    if (error instanceof RangeError) {
      return null;
    }
    throw error;
  }
}

export interface Box {
  readonly top: number;
  readonly left: number;
  readonly width: number;
  readonly height: number;
}

export interface PopoverPlacement {
  readonly top: number;
  readonly left: number;
  readonly side: "above" | "below";
  /** Horizontal offset of the pointer arrow from the popover's left edge. */
  readonly arrowLeft: number;
}

const GAP = 8;
const MARGIN = 8;

/**
 * Centers the popover above the anchor, or below it when the viewport has no
 * room above, and keeps it inside the viewport horizontally.
 */
export function placePopover(
  anchor: Box,
  popover: { readonly width: number; readonly height: number },
  viewport: { readonly width: number; readonly height: number },
): PopoverPlacement {
  const center = anchor.left + anchor.width / 2;
  const maxLeft = Math.max(MARGIN, viewport.width - popover.width - MARGIN);
  const left = Math.min(maxLeft, Math.max(MARGIN, center - popover.width / 2));
  const above = anchor.top - GAP - popover.height;
  const fitsAbove = above >= MARGIN;
  const fitsBelow = anchor.top + anchor.height + GAP + popover.height <= viewport.height - MARGIN;
  const side = fitsAbove || !fitsBelow ? "above" : "below";

  return {
    top: side === "above" ? above : anchor.top + anchor.height + GAP,
    left,
    side,
    arrowLeft: Math.min(popover.width - 12, Math.max(12, center - left)),
  };
}
