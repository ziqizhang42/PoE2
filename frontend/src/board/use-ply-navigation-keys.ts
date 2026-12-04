import { useEffect } from "react";

export interface PlyNavigationKeysOptions {
  readonly ply: number;
  readonly finalPly: number;
  readonly onSeek: (ply: number) => void;
  /**
   * Up and Down go to the alternative before or after the current move. Only
   * while the current move has alternatives; otherwise they scroll as usual.
   */
  readonly branches?: {
    readonly available: boolean;
    readonly onSwitch: (offset: -1 | 1) => void;
  };
}

/**
 * Gives read-only page chrome the familiar Left/Right position shortcuts, and
 * Up/Down between alternative moves where there are some. Controls that
 * already own the arrows, including the board grid and native timeline slider,
 * keep their native keyboard behavior.
 */
export function usePlyNavigationKeys({
  ply,
  finalPly,
  onSeek,
  branches,
}: PlyNavigationKeysOptions): void {
  const branchesAvailable = branches?.available === true;
  const onSwitchBranch = branches?.onSwitch;

  useEffect(() => {
    const navigate = (event: KeyboardEvent): void => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        ownsArrows(event.target)
      ) {
        return;
      }

      const branch = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
      if (branch !== 0) {
        if (branchesAvailable && onSwitchBranch !== undefined) {
          event.preventDefault();
          onSwitchBranch(branch);
        }
        return;
      }

      const step = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
      if (step === 0) {
        return;
      }

      event.preventDefault();
      const target = Math.min(Math.max(ply + step, 0), finalPly);
      if (target !== ply) {
        onSeek(target);
      }
    };

    document.addEventListener("keydown", navigate);
    return () => {
      document.removeEventListener("keydown", navigate);
    };
  }, [branchesAvailable, finalPly, onSeek, onSwitchBranch, ply]);
}

function ownsArrows(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) {
    return false;
  }

  return (
    target.closest(
      'input, select, textarea, [contenteditable="true"], [role="grid"], [role="slider"]',
    ) !== null
  );
}
