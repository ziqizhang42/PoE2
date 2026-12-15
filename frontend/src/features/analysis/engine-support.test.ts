import { describe, expect, it } from "vitest";

import { defaultHandicapHalfPoints, supportedBoardSizes } from "@poe2/engine-wasm";

import { OFFERED_BOARD_SIZES, startingHandicap } from "../variant.ts";
import {
  ENGINE_UNSUPPORTED_MESSAGE,
  engineSupports,
  engineUnsupportedMessage,
  isEngineBoardSize,
} from "./engine-support.ts";

describe("engine support", () => {
  it("has the engine for every board the site offers", () => {
    for (const size of OFFERED_BOARD_SIZES) {
      expect(isEngineBoardSize(size)).toBe(true);
      expect(engineSupports({ boardSize: size, handicapHalfPoints: startingHandicap(size) })).toBe(
        true,
      );
    }
    expect(isEngineBoardSize(9)).toBe(false);
  });

  it("plays only the standard base, the one it scores", () => {
    expect(engineSupports({ boardSize: 7, handicapHalfPoints: 11, base: "2" })).toBe(true);
    expect(engineSupports({ boardSize: 7, handicapHalfPoints: 11, base: "phi" })).toBe(false);
    expect(engineSupports({ boardSize: 9, handicapHalfPoints: 11 })).toBe(false);
  });

  it("starts each board on the handicap the engine counts as fair there, 7 points on 7×7", () => {
    for (const size of supportedBoardSizes) {
      expect(startingHandicap(size)).toBe(defaultHandicapHalfPoints[size]);
    }
    expect(startingHandicap(7)).toBe(14);
  });

  it("says what keeps the engine off, naming every board it plays", () => {
    expect(engineUnsupportedMessage({ boardSize: 11, handicapHalfPoints: 11, base: "e" })).toBe(
      "The engine plays only 3×3, 5×5 and 7×7, so it is off on 11×11.",
    );
    expect(engineUnsupportedMessage({ boardSize: 5, handicapHalfPoints: 16, base: "phi" })).toBe(
      "The engine scores only base 2, so it is off under base φ.",
    );
    expect(ENGINE_UNSUPPORTED_MESSAGE).toBe("The engine cannot analyze this board or base.");
  });
});
