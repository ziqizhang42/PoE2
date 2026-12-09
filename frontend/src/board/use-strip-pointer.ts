import { useRef, useState, type PointerEvent, type RefObject } from "react";

interface Press {
  readonly pointerId: number;
  readonly touch: boolean;
  readonly startX: number;
  readonly startY: number;
  /** A finger has gone far enough sideways to be dragging along the strip. */
  dragging: boolean;
}

/**
 * How far a finger goes, in CSS pixels, before it counts as dragging sideways
 * rather than a tap or the start of a scroll, which the browser may yet take.
 */
const TOUCH_SLOP = 8;

export interface StripPointer {
  /** The ply under the pointer, while it hovers or drags over a position; else `null`. */
  readonly hoveredPly: number | null;
  /** The element spanning the strip's drawing, which a pointer's place is measured against. */
  readonly trackRef: RefObject<HTMLDivElement | null>;
  readonly handlers: {
    readonly onPointerDown: (event: PointerEvent<HTMLElement>) => void;
    readonly onPointerMove: (event: PointerEvent<HTMLElement>) => void;
    readonly onPointerUp: (event: PointerEvent<HTMLElement>) => void;
    readonly onPointerCancel: () => void;
    readonly onPointerLeave: () => void;
  };
}

/**
 * A pointer over a strip under the board: a mouse names the ply it rests on,
 * and pressing or dragging moves to the ply under it. A finger names and moves
 * only once it drags sideways, so a page scrolled with a finger on the strip
 * does not jump; a tap, a touch that barely moves, goes to the ply it touched. The columns are the strip's
 * own, one per ply on its axis, so the ply named is the point under the
 * pointer, and a column past the last move names nothing and moves to the end.
 */
export function useStripPointer({
  columns,
  finalPly,
  ply,
  onSeek,
  focusTarget,
}: {
  readonly columns: number;
  readonly finalPly: number;
  readonly ply: number;
  readonly onSeek: (ply: number) => void;
  /** Takes focus on a press, as a native slider would, so the arrow keys carry on from there. */
  readonly focusTarget: RefObject<HTMLElement | null>;
}): StripPointer {
  const trackRef = useRef<HTMLDivElement>(null);
  const press = useRef<Press | null>(null);
  const [column, setColumn] = useState<number | null>(null);

  const columnAt = (clientX: number): number | null => {
    const box = trackRef.current?.getBoundingClientRect();
    if (box === undefined || box.width === 0) {
      return null;
    }
    const at = Math.floor(((clientX - box.left) / box.width) * columns);
    return Math.min(Math.max(at, 0), columns - 1);
  };

  const seek = (at: number | null): void => {
    if (at === null) {
      return;
    }
    const target = Math.min(at, finalPly);
    if (target !== ply) {
      onSeek(target);
    }
  };

  const end = (): void => {
    press.current = null;
    setColumn(null);
  };

  return {
    hoveredPly: column !== null && column <= finalPly ? column : null,
    trackRef,
    handlers: {
      onPointerDown: (event) => {
        if (event.pointerType === "mouse" && event.button !== 0) {
          return;
        }
        // Without the press's default there is no text selection while dragging,
        // and no native focus either, so the slider takes it here.
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        focusTarget.current?.focus({ preventScroll: true });

        const touch = event.pointerType === "touch";
        press.current = {
          pointerId: event.pointerId,
          touch,
          startX: event.clientX,
          startY: event.clientY,
          dragging: !touch,
        };
        if (!touch) {
          const at = columnAt(event.clientX);
          setColumn(at);
          seek(at);
        }
      },
      onPointerMove: (event) => {
        const held = press.current;
        if (held !== null && held.pointerId !== event.pointerId) {
          return;
        }
        if (held === null && event.pointerType === "touch") {
          return;
        }
        if (held?.dragging === false) {
          if (Math.abs(event.clientX - held.startX) < TOUCH_SLOP) {
            return;
          }
          held.dragging = true;
        }
        const at = columnAt(event.clientX);
        setColumn(at);
        if (held !== null) {
          seek(at);
        }
      },
      onPointerUp: (event) => {
        const held = press.current;
        if (held?.pointerId !== event.pointerId) {
          return;
        }
        if (held.touch) {
          const tapped =
            !held.dragging &&
            Math.abs(event.clientX - held.startX) < TOUCH_SLOP &&
            Math.abs(event.clientY - held.startY) < TOUCH_SLOP;
          if (tapped) {
            seek(columnAt(event.clientX));
          }
          end();
          return;
        }
        press.current = null;
        // A mouse let go off the strip hovers over nothing.
        const box = event.currentTarget.getBoundingClientRect();
        const inside =
          event.clientX >= box.left &&
          event.clientX <= box.right &&
          event.clientY >= box.top &&
          event.clientY <= box.bottom;
        if (!inside) {
          setColumn(null);
        }
      },
      // The browser took a finger's drag to scroll the page.
      onPointerCancel: end,
      onPointerLeave: () => {
        if (press.current === null) {
          setColumn(null);
        }
      },
    },
  };
}
