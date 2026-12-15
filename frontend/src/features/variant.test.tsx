import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { defaultHandicapHalfPoints, STANDARD_VARIANT } from "@poe2/rules";

import { VariantChip } from "./variant-chip.tsx";
import { ALL_BOARD_SIZES, formatVariant, OFFERED_BOARD_SIZES, variantOfSize } from "./variant.ts";

describe("variantOfSize", () => {
  it("starts a board at its own handicap and keeps the base it is given", () => {
    expect(variantOfSize(5, "phi")).toStrictEqual({
      boardSize: 5,
      handicapHalfPoints: defaultHandicapHalfPoints(5),
      base: "phi",
    });
  });

  it("leaves the standard base unwritten", () => {
    expect(variantOfSize(7, "2")).toStrictEqual(STANDARD_VARIANT);
  });

  it("gives the boards without a known handicap the standard game's", () => {
    for (const size of ALL_BOARD_SIZES.filter((size) => !OFFERED_BOARD_SIZES.includes(size))) {
      expect(variantOfSize(size).handicapHalfPoints).toBe(STANDARD_VARIANT.handicapHalfPoints);
    }
  });
});

describe("formatVariant", () => {
  it("leaves base 2 unsaid and names any other", () => {
    expect(formatVariant(STANDARD_VARIANT)).toBe("7×7, 7-point handicap");
    expect(formatVariant({ boardSize: 7, handicapHalfPoints: 11 })).toBe("7×7, 5.5-point handicap");
    expect(formatVariant({ boardSize: 9, handicapHalfPoints: 0, base: "e" })).toBe(
      "9×9, no handicap, base e",
    );
  });
});

describe("VariantChip", () => {
  it("shows a base other than 2 after the handicap, named on hover", () => {
    render(<VariantChip variant={{ boardSize: 11, handicapHalfPoints: 11, base: "phi" }} />);

    expect(screen.getByText("11×11, 5.5-point handicap, base φ")).toHaveClass("sr-only");
    expect(screen.getByText("φ").parentElement).toHaveAttribute("title", "the golden ratio");
  });

  it("says nothing of the standard base", () => {
    render(<VariantChip variant={STANDARD_VARIANT} />);

    expect(screen.queryByText(/base/u)).not.toBeInTheDocument();
  });
});
