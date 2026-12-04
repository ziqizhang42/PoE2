import type { Variant } from "@poe2/rules";

import { formatHalfPoints } from "../board/half-points.ts";
import { CHIP_GROUP, ToggleChip } from "../ui/toggle-chip.tsx";
import {
  formatBoardSize,
  HANDICAP_CHOICES,
  OFFERED_BOARD_SIZES,
  variantOfSize,
} from "./variant.ts";

type VariantPickerProps = {
  /** Prefixes the ids and radio name, so two pickers can share a page. */
  readonly idPrefix: string;
  readonly variant: Variant;
  readonly disabled?: boolean;
  /** A new size starts at that size's own handicap. */
  readonly onChange: (variant: Variant) => void;
};

/** Board-size chips, then a handicap menu in half-point steps. */
export function VariantPicker({
  idPrefix,
  variant,
  disabled = false,
  onChange,
}: VariantPickerProps) {
  const handicapId = `${idPrefix}-handicap`;

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div className={CHIP_GROUP} role="radiogroup" aria-label="Board size">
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

      <div className="flex items-center gap-2">
        <label htmlFor={handicapId} className="text-sm text-ink-2">
          Player 2 starts
        </label>
        <select
          id={handicapId}
          aria-label="Player 2's head start, in points"
          value={variant.handicapHalfPoints}
          disabled={disabled}
          onChange={(event) => {
            onChange({ ...variant, handicapHalfPoints: Number(event.target.value) });
          }}
          className="num rounded-md border border-line bg-tile-hi px-2 py-1 text-sm text-ink focus:border-transparent focus:outline-2 focus:outline-offset-0 focus:outline-pen-1 disabled:opacity-55"
        >
          {HANDICAP_CHOICES.map((halfPoints) => (
            <option key={halfPoints} value={halfPoints}>
              {formatHalfPoints(halfPoints)}
            </option>
          ))}
        </select>
        <span className="text-sm text-ink-2" aria-hidden="true">
          points ahead
        </span>
      </div>
    </div>
  );
}
