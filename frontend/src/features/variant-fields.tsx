import { useId, useState, type CSSProperties } from "react";

import {
  baseInfo,
  MAX_HANDICAP_HALF_POINTS,
  MIN_HANDICAP_HALF_POINTS,
  normalizeVariant,
  parseBase,
  variantBase,
  type BaseId,
  type Variant,
} from "@poe2/rules";

import { formatHalfPoints } from "../board/half-points.ts";
import { Button } from "../ui/button.tsx";
import { CHIP_GROUP, ToggleChip } from "../ui/toggle-chip.tsx";
import { BASE_CHOICES, baseNote, nearbyConstant, unreadableNote } from "./base-notes.ts";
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
  /** The sizes offered; those the engine plays when left out. */
  readonly sizes?: readonly number[];
  /** Whether the base can be chosen too, as it can for a casual game. */
  readonly withBase?: boolean;
  readonly disabled?: boolean;
  /** A new size starts at that size's own handicap, keeping the base. */
  readonly onChange: (variant: Variant) => void;
};

/** Board-size chips, then Player 2's handicap on a slider, then the base if it is offered. */
export function VariantPicker({
  idPrefix,
  variant,
  sizes = OFFERED_BOARD_SIZES,
  withBase = false,
  disabled = false,
  onChange,
}: VariantPickerProps) {
  return (
    <div className="grid gap-3">
      <BoardSizeChips
        idPrefix={idPrefix}
        variant={variant}
        sizes={sizes}
        disabled={disabled}
        onChange={onChange}
      />
      <HandicapSlider
        variant={variant}
        disabled={disabled}
        onChange={(handicapHalfPoints) => {
          onChange({ ...variant, handicapHalfPoints });
        }}
      />
      {withBase ? (
        <BaseField
          idPrefix={idPrefix}
          base={variantBase(variant)}
          disabled={disabled}
          onChange={(base) => {
            onChange(normalizeVariant({ ...variant, base }));
          }}
        />
      ) : null}
    </div>
  );
}

/**
 * A chip for each board size; a new size starts at its own handicap, keeping
 * the base. The chips are small, unless they sit beside full-size ones.
 */
export function BoardSizeChips({
  idPrefix,
  variant,
  sizes = OFFERED_BOARD_SIZES,
  disabled = false,
  chipSize = "sm",
  onChange,
}: Omit<VariantPickerProps, "withBase"> & { readonly chipSize?: "sm" | "md" }) {
  return (
    <div className={`${CHIP_GROUP} justify-self-start`} role="radiogroup" aria-label="Board size">
      {sizes.map((size) => (
        <ToggleChip
          key={size}
          type="radio"
          name={`${idPrefix}-size`}
          size={chipSize}
          label={formatBoardSize(size)}
          checked={variant.boardSize === size}
          disabled={disabled}
          onChange={() => {
            onChange(variantOfSize(size, variantBase(variant)));
          }}
        />
      ))}
    </div>
  );
}

/**
 * The base, which each further piece multiplies a line by: chips for 2 and
 * the best-known constants, and a box for any other, a decimal or a name.
 * What the box holds is only played once it reads as a base.
 */
export function BaseField({
  idPrefix,
  base,
  disabled = false,
  onChange,
}: {
  readonly idPrefix: string;
  readonly base: BaseId;
  readonly disabled?: boolean;
  readonly onChange: (base: BaseId) => void;
}) {
  const inputId = useId();
  const noteId = useId();
  const [entered, setEntered] = useState(() =>
    BASE_CHOICES.includes(base) ? "" : baseInfo(base).symbol,
  );
  // A base set from outside, as when a rated game takes the standard one, clears the box.
  const enteredBase = parseBase(entered);
  const typed = enteredBase !== null && enteredBase !== base ? "" : entered;
  const unreadable = typed.trim() !== "" && parseBase(typed) === null;
  const nearby = unreadable ? null : nearbyConstant(base);
  const info = baseInfo(base);

  return (
    <div className="rounded-md border border-line bg-sunken px-4 py-4 sm:px-5">
      <div className="flex items-baseline justify-between gap-4">
        <span className="font-display text-sm font-semibold text-ink">Base</span>
        <span
          aria-hidden="true"
          className="num shrink-0 rounded-full bg-surface px-2.5 py-1 text-xs font-semibold text-ink"
        >
          {info.symbol}
        </span>
      </div>
      <p className="mt-1 text-xs leading-relaxed text-ink-3">
        A line of <i>n</i> pieces is worth base<sup>n−1</sup>.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <div className={CHIP_GROUP} role="radiogroup" aria-label="Base" aria-describedby={noteId}>
          {BASE_CHOICES.map((choice) => (
            <ToggleChip
              key={choice}
              type="radio"
              name={`${idPrefix}-base`}
              size="sm"
              label={baseInfo(choice).symbol}
              aria-label={baseInfo(choice).name ?? baseInfo(choice).symbol}
              checked={base === choice}
              disabled={disabled}
              onChange={() => {
                setEntered("");
                onChange(choice);
              }}
            />
          ))}
        </div>
        <label htmlFor={inputId} className="sr-only">
          Another base
        </label>
        <input
          id={inputId}
          type="text"
          autoComplete="off"
          spellCheck={false}
          placeholder="Other: 1.7, golden ratio…"
          value={typed}
          disabled={disabled}
          aria-invalid={unreadable}
          aria-describedby={noteId}
          onChange={(event) => {
            const text = event.currentTarget.value;
            setEntered(text);
            const parsed = parseBase(text);
            if (parsed !== null) {
              onChange(parsed);
            }
          }}
          className="w-44 min-w-0 rounded-full border border-line bg-tile-hi px-3 py-1 font-mono text-xs text-ink focus:border-transparent focus:outline-2 focus:outline-offset-0 focus:outline-pen-1"
        />
      </div>
      <p
        id={noteId}
        aria-live="polite"
        className={`mt-2 text-xs leading-relaxed ${unreadable ? "font-medium text-pen-2-text" : "text-ink-3"}`}
      >
        {unreadable ? `${unreadableNote(typed)} Still playing ${info.symbol}.` : baseNote(base)}
      </p>
      {nearby === null ? null : (
        <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ink-2">
          <span>
            That&apos;s nearly {baseInfo(nearby).symbol}, {baseInfo(nearby).name}.
          </span>
          <Button
            size="sm"
            variant="surface"
            disabled={disabled}
            onClick={() => {
              setEntered(BASE_CHOICES.includes(nearby) ? "" : baseInfo(nearby).symbol);
              onChange(nearby);
            }}
          >
            Play {baseInfo(nearby).symbol}
          </Button>
        </p>
      )}
    </div>
  );
}

/**
 * Player 2's handicap on a slider, in half-point steps. A yellow line marks
 * the board's usual handicap, and the thumb takes a yellow ring on it.
 */
export function HandicapSlider({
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
          Player 2&apos;s handicap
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
          aria-valuetext={`${formatPoints(value)}${onUsual ? ", the usual handicap" : ""}`}
          style={sliderStyle}
          onChange={(event) => {
            onChange(event.currentTarget.valueAsNumber);
          }}
          className="settings-slider block w-full"
        />
        {onUsual ? null : (
          <span
            aria-hidden="true"
            data-testid="usual-handicap"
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
