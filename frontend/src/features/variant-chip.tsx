import { baseInfo, isStandardBase, variantBase, type Variant } from "@poe2/rules";

import { formatHalfPoints } from "../board/half-points.ts";
import { formatBoardSize, formatVariant } from "./variant.ts";

/**
 * The board size and Player 2's handicap, side by side in one chip, and the
 * base after them when it is not the standard 2.
 */
export function VariantChip({ variant }: { readonly variant: Variant }) {
  const handicap = variant.handicapHalfPoints;
  const base = variantBase(variant);

  return (
    <span className="inline-flex items-center rounded-full bg-sunken py-1 text-xs leading-none font-medium whitespace-nowrap text-ink-2">
      <span className="sr-only">{formatVariant(variant)}</span>
      <span aria-hidden="true" className="num pr-2 pl-2.5 font-semibold text-ink">
        {formatBoardSize(variant.boardSize)}
      </span>
      <span aria-hidden="true" className="h-3 w-px bg-ink-3/40" />
      <span aria-hidden="true" className="pr-2.5 pl-2">
        {handicap === 0 ? (
          "no handicap"
        ) : (
          <>
            <span className="num font-semibold text-ink">{formatHalfPoints(handicap)}</span>{" "}
            handicap
          </>
        )}
      </span>
      {isStandardBase(base) ? null : (
        <>
          <span aria-hidden="true" className="h-3 w-px bg-ink-3/40" />
          <span aria-hidden="true" className="pr-2.5 pl-2" title={baseInfo(base).name ?? undefined}>
            base <span className="num font-semibold text-ink">{baseInfo(base).symbol}</span>
          </span>
        </>
      )}
    </span>
  );
}
