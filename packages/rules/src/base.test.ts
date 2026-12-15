import { describe, expect, it } from "vitest";

import {
  BASE_CONSTANTS,
  baseInfo,
  baseValue,
  formatBase,
  isValidBase,
  lineValue,
  parseBase,
  signAtBase,
  STANDARD_BASE,
} from "./base.js";
import type { Board } from "./board.js";
import { exactLeader, marginHalfPoints, resultIfFull, scoreBoard } from "./score.js";
import { canDraw, isStandardVariant, normalizeVariant, sameVariant } from "./variant.js";
import { createGame } from "./game.js";

describe("bases", () => {
  it("writes each base one way: a decimal from 1 to 4 with two places at most, or a constant", () => {
    for (const valid of ["1", "1.05", "1.5", "1.7", "2", "2.25", "3.99", "4", "e", "pi", "phi"]) {
      expect(isValidBase(valid)).toBe(true);
    }
    for (const invalid of ["0.9", "1.50", "2.0", "4.01", "5", "1.005", "01.5", "tau", "", "i"]) {
      expect(isValidBase(invalid)).toBe(false);
    }
  });

  it("reads what a person types", () => {
    expect(parseBase(" 1.70 ")).toBe("1.7");
    expect(parseBase("2.00")).toBe("2");
    expect(parseBase("002")).toBe("2");
    expect(parseBase("4.")).toBe("4");
    expect(parseBase("Golden Ratio")).toBe("phi");
    expect(parseBase("φ")).toBe("phi");
    expect(parseBase("π")).toBe("pi");
    expect(parseBase("√2")).toBe("sqrt2");
    expect(parseBase("sqrt(2)")).toBe("sqrt2");
    expect(parseBase("1 + √2")).toBe("silver");
    expect(parseBase("plastic number")).toBe("plastic");
    expect(parseBase("E")).toBe("e");
    for (const unreadable of ["2.718", "0.5", "4.5", "-2", "1/2", "tau", "two"]) {
      expect(parseBase(unreadable)).toBeNull();
    }
  });

  it("names and values every constant, smallest first", () => {
    expect(BASE_CONSTANTS).toEqual(["plastic", "sqrt2", "phi", "silver", "e", "pi"]);
    expect(baseInfo("phi")).toEqual({
      id: "phi",
      symbol: "φ",
      name: "the golden ratio",
      value: 1.618_033_988_749_895,
    });
    expect(baseValue("e")).toBe(Math.E);
    expect(baseValue("plastic") ** 3).toBeCloseTo(baseValue("plastic") + 1, 14);
    expect(formatBase("1.7")).toBe("1.7");
    expect(formatBase("silver")).toBe("1+√2");
    expect(baseInfo("2.25").name).toBeNull();
    expect(() => baseValue("tau")).toThrow(RangeError);
  });

  it("multiplies a line out, so the standard base stays whole", () => {
    expect(lineValue(5)).toBe(16);
    expect(lineValue(1, "pi")).toBe(1);
    expect(lineValue(3, "1.5")).toBe(2.25);
    expect(lineValue(3, "phi")).toBeCloseTo(lineValue(2, "phi") + 1, 14);
  });

  it("finds a sum's sign exactly where doubles cannot", () => {
    // 100·1.7² − 289 is zero, though the doubles miss it.
    expect(1.7 * 1.7 * 100 - 289).not.toBe(0);
    expect(signAtBase([-289, 0, 100], "1.7")).toBe(0);
    expect(signAtBase([-288, 0, 100], "1.7")).toBe(1);
    // Each constant's own equation vanishes, and a hair either side does not.
    expect(signAtBase([-1, -1, 1], "phi")).toBe(0);
    expect(signAtBase([-2, 0, 1], "sqrt2")).toBe(0);
    expect(signAtBase([-1, -2, 1], "silver")).toBe(0);
    expect(signAtBase([-1, -1, 0, 1], "plastic")).toBe(0);
    expect(signAtBase([0, -1, -2, -1, 1, 1], "plastic")).toBe(0);
    expect(signAtBase([-1, -1, 1, 0, 0, 0, 0, 0, 0, 0, 1], "phi")).toBe(1);
    // e and π cancel only when nothing is left.
    expect(signAtBase([0, 0, 0], "e")).toBe(0);
    expect(signAtBase([-7, 0, 1], "e")).toBe(1);
    expect(signAtBase([-10, 0, 1], "pi")).toBe(-1);
    // 355/113 is π to six places; the digits still tell them apart.
    expect(signAtBase([-355, 113], "pi")).toBe(-1);
    expect(() => signAtBase([0.5], "2")).toThrow(RangeError);
  });
});

describe("scoring under another base", () => {
  /** Full 3×3 boards, row by row from a1. */
  const LEVEL_UNDER_ROOT_TWO: Board = [1, 2, 2, 1, 1, 1, 1, 2, 2];
  const HALF_POINT_DRAW: Board = [1, 1, 1, 1, 2, 1, 2, 2, 2];

  it("calls an exact tie a draw even when the doubles lean one way", () => {
    const scores = scoreBoard(LEVEL_UNDER_ROOT_TWO, "sqrt2");
    // The doubles leave Player 1 a hair ahead; the margin calls that hair level.
    expect(scores.playerOne * 2 - (scores.playerTwo * 2 + 8)).toBeGreaterThan(0);
    expect(marginHalfPoints(scores, 8)).toBe(0);

    expect(exactLeader(LEVEL_UNDER_ROOT_TWO, 8, "sqrt2")).toBeNull();
    expect(resultIfFull(LEVEL_UNDER_ROOT_TWO, 8, "sqrt2")).toEqual({
      scores,
      winner: null,
      marginHalfPoints: 0,
    });
    expect(resultIfFull(LEVEL_UNDER_ROOT_TWO, 7, "sqrt2")?.winner).toBe(1);
    expect(resultIfFull(LEVEL_UNDER_ROOT_TWO, 9, "sqrt2")?.winner).toBe(2);
  });

  it("can draw with a half-point handicap once a line is worth a half point more", () => {
    expect(scoreBoard(HALF_POINT_DRAW, "1.5")).toEqual({ playerOne: 8.25, playerTwo: 6.75 });
    expect(resultIfFull(HALF_POINT_DRAW, 3, "1.5")?.winner).toBeNull();
    expect(resultIfFull(HALF_POINT_DRAW, 3)?.winner).toBe(1);
    expect(canDraw({ boardSize: 3, handicapHalfPoints: 3, base: "1.5" })).toBe(true);
    expect(canDraw({ boardSize: 3, handicapHalfPoints: 3, base: "3" })).toBe(false);
    expect(canDraw({ boardSize: 3, handicapHalfPoints: 3 })).toBe(false);
  });

  it("plays a game under its base and leaves the standard base unwritten", () => {
    const game = createGame({ boardSize: 3, handicapHalfPoints: 3, base: "1.5" });
    expect(game.variant).toEqual({ boardSize: 3, handicapHalfPoints: 3, base: "1.5" });
    expect(
      createGame({ boardSize: 7, handicapHalfPoints: 14, base: STANDARD_BASE }).variant,
    ).toEqual({
      boardSize: 7,
      handicapHalfPoints: 14,
    });
    expect(normalizeVariant({ boardSize: 5, handicapHalfPoints: 16, base: "2" })).toEqual({
      boardSize: 5,
      handicapHalfPoints: 16,
    });
    expect(isStandardVariant({ boardSize: 7, handicapHalfPoints: 14, base: "2" })).toBe(true);
    expect(isStandardVariant({ boardSize: 7, handicapHalfPoints: 14, base: "e" })).toBe(false);
    expect(
      sameVariant(
        { boardSize: 3, handicapHalfPoints: 3 },
        { boardSize: 3, handicapHalfPoints: 3, base: "2" },
      ),
    ).toBe(true);
    expect(() => createGame({ boardSize: 7, handicapHalfPoints: 11, base: "tau" })).toThrow(
      RangeError,
    );
  });
});
