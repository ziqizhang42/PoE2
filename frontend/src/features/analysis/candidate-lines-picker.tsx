import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

import { ChevronDownIcon } from "../../ui/icons.tsx";
import { SELECT_TRIGGER, SELECT_TRIGGER_BASE } from "../../ui/select-styles.ts";
import { StepSlider } from "../../ui/step-slider.tsx";
import {
  ALL_LINES,
  CANDIDATE_COUNTS,
  formatCandidateLines,
  formatLineCount,
  MCTS_CANDIDATE_COUNTS,
  MCTS_LINE_SHARES,
  type CandidateLines,
  type MctsCandidateCount,
} from "./analysis-settings.ts";

/** About the open panel's height, with one slider or two, to judge whether it fits below. */
const PANEL_PX = { one: 150, two: 280 } as const;

/**
 * The candidate lines a search shows, chosen in a panel the button opens, as
 * a drop-down's list opens: a slider of how many lines, 1 to 5 for minimax and
 * up to every move for MCTS, and for MCTS a slider of the share of its
 * simulations each needs, down to any, so that every line it gives is shown.
 * Each snaps to its stops. A
 * press elsewhere closes the panel, and Escape closes it, not a dialog it is
 * in, and gives focus back to the button. It opens upwards when there is no
 * room below.
 *
 * Name it with `labelledBy`, the ID of a visible label.
 */
export function CandidateLinesPicker({
  lines,
  labelledBy,
  onChange,
}: {
  readonly lines: CandidateLines;
  readonly labelledBy: string;
  readonly onChange: (lines: CandidateLines) => void;
}) {
  const panelId = useId();
  const valueId = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [above, setAbove] = useState(false);
  const { count, share } = lines;
  // Minimax counts no simulations, so it has no share, and each line costs it depth.
  const counts: readonly MctsCandidateCount[] =
    share === null ? CANDIDATE_COUNTS : MCTS_CANDIDATE_COUNTS;

  // A press anywhere else closes the panel.
  useEffect(() => {
    if (!open) {
      return;
    }
    const close = (event: PointerEvent) => {
      if (!(event.target instanceof Node && root.current?.contains(event.target) === true)) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
    };
  }, [open]);

  const toggle = (): void => {
    if (open) {
      setOpen(false);
      return;
    }
    const box = button.current?.getBoundingClientRect();
    const needed = share === null ? PANEL_PX.one : PANEL_PX.two;
    const below = box === undefined ? needed : window.innerHeight - box.bottom;
    setAbove(box !== undefined && below < needed && box.top > below);
    setOpen(true);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === "Escape" && open) {
      // Closes the panel, not a dialog it is in.
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      button.current?.focus();
    }
  };

  return (
    <div ref={root} className="relative inline-flex" onKeyDown={onKeyDown}>
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-labelledby={`${labelledBy} ${valueId}`}
        onClick={toggle}
        className={`${SELECT_TRIGGER_BASE} ${SELECT_TRIGGER.field}`}
      >
        <span id={valueId}>{formatCandidateLines(lines)}</span>
        <span
          className={`shrink-0 text-ink-3 transition-transform duration-150 ${open ? "rotate-180" : ""}`}
        >
          <ChevronDownIcon className="size-3.5" />
        </span>
      </button>
      <div
        id={panelId}
        role="group"
        aria-labelledby={labelledBy}
        hidden={!open}
        className={`absolute right-0 z-40 grid w-72 max-w-[calc(100vw-2rem)] gap-2 rounded-md border border-card-line bg-surface p-2 shadow-lift-2 ${above ? "bottom-full mb-1.5" : "top-full mt-1.5"}`}
      >
        <StepSlider
          label="Lines"
          index={counts.indexOf(count)}
          maximum={counts.length - 1}
          visibleValue={formatLineCount(count)}
          accessibleValue={
            share === null || count === ALL_LINES
              ? formatLineCount(count)
              : `up to ${formatLineCount(count)}`
          }
          ends={["1", share === null ? String(counts.at(-1)) : "All"]}
          onChange={(index) => {
            onChange({ count: counts[index] ?? count, share });
          }}
        />
        {/* Minimax counts no simulations, so it has lines alone. */}
        {share === null ? null : (
          <StepSlider
            label="Sims"
            index={MCTS_LINE_SHARES.indexOf(share)}
            maximum={MCTS_LINE_SHARES.length - 1}
            visibleValue={share === "any" ? "any" : `≥${share}`}
            accessibleValue={
              share === "any"
                ? "any share of the simulations"
                : `at least ${share} of the simulations`
            }
            ends={[MCTS_LINE_SHARES[0], "Any"]}
            onChange={(index) => {
              onChange({ count, share: MCTS_LINE_SHARES[index] ?? share });
            }}
          />
        )}
      </div>
    </div>
  );
}
