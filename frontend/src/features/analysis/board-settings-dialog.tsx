import { useId, useState, type CSSProperties } from "react";

import { MAX_HANDICAP_HALF_POINTS, MIN_HANDICAP_HALF_POINTS, type Variant } from "@poe2/rules";

import { formatHalfPoints } from "../../board/half-points.ts";
import { Button } from "../../ui/button.tsx";
import { Modal } from "../../ui/modal.tsx";
import { ToggleChip } from "../../ui/toggle-chip.tsx";
import {
  describeVariant,
  formatBoardSize,
  OFFERED_BOARD_SIZES,
  startingHandicap,
  variantOfSize,
} from "../variant.ts";

const SECTION = "rounded-md border border-line bg-sunken px-4 py-4 sm:px-5";
const SECTION_TITLE = "font-display text-sm font-semibold text-ink";
const SECTION_NOTE = "mt-1 text-xs leading-relaxed text-ink-3";

/** The analysis board's size and Player 2's head start, saved together. */
export function BoardSettingsDialog({
  dialogId,
  variant,
  onSave,
  onDismiss,
}: {
  readonly dialogId?: string;
  readonly variant: Variant;
  readonly onSave: (variant: Variant) => void;
  readonly onDismiss: () => void;
}) {
  const titleId = useId();
  const sizeId = useId();
  const [draft, setDraft] = useState(variant);

  return (
    <Modal
      labelledBy={titleId}
      width="medium"
      panelClassName="max-h-[calc(100dvh-2rem)] overflow-y-auto"
      onDismiss={onDismiss}
      {...(dialogId === undefined ? {} : { panelId: dialogId })}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSave(draft);
        }}
      >
        <p className="mb-1 text-xs font-medium tracking-wide text-pen-2-text uppercase">
          Analysis board
        </p>
        <h2 id={titleId} className="font-display text-xl font-medium tracking-tight text-ink">
          Board settings
        </h2>

        <div className="mt-6 grid gap-3">
          <section
            aria-labelledby={sizeId}
            className={`${SECTION} flex flex-wrap items-center justify-between gap-4`}
          >
            <div>
              <h3 id={sizeId} className={SECTION_TITLE}>
                Board size
              </h3>
              <p className={SECTION_NOTE}>Each size keeps its own move tree.</p>
            </div>
            <div
              role="radiogroup"
              aria-labelledby={sizeId}
              className="inline-flex gap-1 rounded-full border border-line bg-surface p-1"
            >
              {OFFERED_BOARD_SIZES.map((size) => (
                <ToggleChip
                  key={size}
                  type="radio"
                  name={`${sizeId}-size`}
                  label={formatBoardSize(size)}
                  checked={draft.boardSize === size}
                  onChange={() => {
                    setDraft(variantOfSize(size));
                  }}
                />
              ))}
            </div>
          </section>

          <HeadStartSlider
            variant={draft}
            onChange={(handicapHalfPoints) => {
              setDraft({ ...draft, handicapHalfPoints });
            }}
          />
        </div>

        <div className="mt-6 flex items-center justify-end gap-2 border-t border-line pt-4">
          <Button variant="quiet" onClick={onDismiss}>
            Cancel
          </Button>
          <Button variant="primary" type="submit">
            Save
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function HeadStartSlider({
  variant,
  onChange,
}: {
  readonly variant: Variant;
  readonly onChange: (handicapHalfPoints: number) => void;
}) {
  const inputId = useId();
  const noteId = useId();
  const value = variant.handicapHalfPoints;
  const usual = startingHandicap(variant.boardSize);
  const sliderStyle = { "--slider-position": trackPosition(value) } as CSSProperties;

  return (
    <section className={SECTION}>
      <div className="flex items-baseline justify-between gap-4">
        <label htmlFor={inputId} className={SECTION_TITLE}>
          Player 2&apos;s head start
        </label>
        <output
          htmlFor={inputId}
          className="num shrink-0 rounded-full bg-surface px-2.5 py-1 text-xs font-semibold text-ink"
        >
          {formatPoints(value)}
        </output>
      </div>
      <input
        id={inputId}
        type="range"
        min={MIN_HANDICAP_HALF_POINTS}
        max={MAX_HANDICAP_HALF_POINTS}
        step={1}
        value={value}
        aria-valuetext={formatPoints(value)}
        aria-describedby={noteId}
        style={sliderStyle}
        onChange={(event) => {
          onChange(event.currentTarget.valueAsNumber);
        }}
        className="settings-slider mt-4 w-full"
      />
      <div className="relative mt-2 h-6 text-xs text-ink-3">
        <span aria-hidden="true" className="absolute left-0">
          {formatHalfPoints(MIN_HANDICAP_HALF_POINTS)}
        </span>
        <button
          type="button"
          disabled={value === usual}
          onClick={() => {
            onChange(usual);
          }}
          style={{ left: thumbCentre(usual) }}
          className="absolute -translate-x-1/2 cursor-pointer rounded-full px-1.5 whitespace-nowrap text-ink-2 underline decoration-line underline-offset-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-pen-1 disabled:cursor-default disabled:text-ink-3 disabled:no-underline"
        >
          usual {formatHalfPoints(usual)}
        </button>
        <span aria-hidden="true" className="absolute right-0">
          {formatHalfPoints(MAX_HANDICAP_HALF_POINTS)}
        </span>
      </div>
      <p id={noteId} className={SECTION_NOTE}>
        {describeVariant(variant)}
      </p>
    </section>
  );
}

/** "8 points", "5½ points", "1 point". */
function formatPoints(halfPoints: number): string {
  return `${formatHalfPoints(halfPoints)} ${halfPoints === 2 ? "point" : "points"}`;
}

function fraction(halfPoints: number): number {
  return (
    (halfPoints - MIN_HANDICAP_HALF_POINTS) / (MAX_HANDICAP_HALF_POINTS - MIN_HANDICAP_HALF_POINTS)
  );
}

function trackPosition(halfPoints: number): string {
  return `${String(fraction(halfPoints) * 100)}%`;
}

/** Where the slider's 1.125rem thumb is centred for `halfPoints`. */
function thumbCentre(halfPoints: number): string {
  return `calc(0.5625rem + (100% - 1.125rem) * ${String(fraction(halfPoints))})`;
}
