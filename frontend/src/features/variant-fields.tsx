import { useId, type CSSProperties } from "react";

import { MAX_HANDICAP_HALF_POINTS, MIN_HANDICAP_HALF_POINTS, type Variant } from "@poe2/rules";

import { formatHalfPoints } from "../board/half-points.ts";
import { CHIP_GROUP, ToggleChip } from "../ui/toggle-chip.tsx";
import {
  formatBoardSize,
  OFFERED_BOARD_SIZES,
  startingHandicap,
  variantOfSize,
} from "./variant.ts";

type VariantPickerProps = {
  /** Prefixes the radio name, so two pickers can share a page. */
  readonly idPrefix: string;
  readonly variant: Variant;
  readonly disabled?: boolean;
  /** A new size starts at that size's own handicap. */
  readonly onChange: (variant: Variant) => void;
};

/** Board-size chips, then Player 2's head start on a slider. */
export function VariantPicker({
  idPrefix,
  variant,
  disabled = false,
  onChange,
}: VariantPickerProps) {
  return (
    <div className="grid gap-3">
      <div className={`${CHIP_GROUP} justify-self-start`} role="radiogroup" aria-label="Board size">
        {OFFERED_BOARD_SIZES.map((size) => (
          <ToggleChip
            key={size}
            type="radio"
            name={`${idPrefix}-size`}
            size="sm"
            label={formatBoardSize(size)}
            checked={variant.boardSize === size}
            disabled={disabled}
            onChange={() => {
              onChange(variantOfSize(size));
            }}
          />
        ))}
      </div>
      <HeadStartSlider
        variant={variant}
        disabled={disabled}
        onChange={(handicapHalfPoints) => {
          onChange({ ...variant, handicapHalfPoints });
        }}
      />
    </div>
  );
}

/**
 * Player 2's head start on a slider, in half-point steps. A yellow line marks
 * the board's usual head start, and the thumb takes a yellow ring on it.
 */
export function HeadStartSlider({
  variant,
  disabled = false,
  onChange,
}: {
  readonly variant: Variant;
  readonly disabled?: boolean;
  readonly onChange: (handicapHalfPoints: number) => void;
}) {
  const inputId = useId();
  const value = variant.handicapHalfPoints;
  const usual = startingHandicap(variant.boardSize);
  const onUsual = value === usual;
  const sliderStyle = {
    "--slider-position": trackPosition(value),
    ...(onUsual ? { "--slider-thumb-ring": "var(--default-mark)" } : {}),
  } as CSSProperties;

  return (
    <div className="rounded-md border border-line bg-sunken px-4 py-4 sm:px-5">
      <div className="flex items-baseline justify-between gap-4">
        <label htmlFor={inputId} className="font-display text-sm font-semibold text-ink">
          Player 2&apos;s head start
        </label>
        {/* The slider announces its own value; this repeats it for the eye. */}
        <span
          aria-hidden="true"
          className="num shrink-0 rounded-full bg-surface px-2.5 py-1 text-xs font-semibold text-ink"
        >
          {formatPoints(value)}
        </span>
      </div>
      <div className="relative mt-4">
        <input
          id={inputId}
          type="range"
          min={MIN_HANDICAP_HALF_POINTS}
          max={MAX_HANDICAP_HALF_POINTS}
          step={1}
          value={value}
          disabled={disabled}
          aria-valuetext={`${formatPoints(value)}${onUsual ? ", the usual head start" : ""}`}
          style={sliderStyle}
          onChange={(event) => {
            onChange(event.currentTarget.valueAsNumber);
          }}
          className="settings-slider block w-full"
        />
        {onUsual ? null : (
          <span
            aria-hidden="true"
            data-testid="usual-head-start"
            style={{ left: thumbCentre(usual) }}
            className="pointer-events-none absolute top-1/2 h-3.5 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-default-mark"
          />
        )}
      </div>
      <div aria-hidden="true" className="mt-2 flex justify-between text-xs text-ink-3">
        <span>{formatHalfPoints(MIN_HANDICAP_HALF_POINTS)}</span>
        <span>{formatHalfPoints(MAX_HANDICAP_HALF_POINTS)}</span>
      </div>
    </div>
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
