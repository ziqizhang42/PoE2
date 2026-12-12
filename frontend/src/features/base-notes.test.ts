import { describe, expect, it } from "vitest";

import { BASE_CONSTANTS, isValidBase } from "@poe2/rules";

import { BASE_CHOICES, baseNote, nearbyConstant, unreadableNote } from "./base-notes.ts";

describe("BASE_CHOICES", () => {
  it("offers the standard base first and leaves two constants to be found", () => {
    expect(BASE_CHOICES[0]).toBe("2");
    expect(BASE_CHOICES.every(isValidBase)).toBe(true);
    expect(BASE_CHOICES).not.toContain("silver");
    expect(BASE_CHOICES).not.toContain("plastic");
  });
});

describe("baseNote", () => {
  it("says something of its own about every constant, and congratulates the hidden ones", () => {
    const notes = BASE_CONSTANTS.map(baseNote);
    expect(new Set(notes).size).toBe(BASE_CONSTANTS.length);
    expect(baseNote("silver")).toMatch(/^You found/u);
    expect(baseNote("plastic")).toMatch(/^You found/u);
    expect(baseNote("phi")).not.toMatch(/^You found/u);
  });

  it("calls 2 the standard game, and 1 a game where length is worth nothing", () => {
    expect(baseNote("2")).toMatch(/standard game/u);
    expect(baseNote("1")).toMatch(/Every line is worth 1/u);
  });

  it("prices five in a row against the standard 16 for a decimal", () => {
    expect(baseNote("1.5")).toBe(
      "Lines grow more slowly than in the standard game: five in a row pay 5.06, not 16.",
    );
    expect(baseNote("2.5")).toBe(
      "Lines grow faster than in the standard game: five in a row pay 39.06, not 16.",
    );
  });
});

describe("nearbyConstant", () => {
  it("names the constant a decimal is within a hundredth of", () => {
    expect(nearbyConstant("1.62")).toBe("phi");
    expect(nearbyConstant("1.41")).toBe("sqrt2");
    expect(nearbyConstant("1.32")).toBe("plastic");
    expect(nearbyConstant("2.41")).toBe("silver");
    expect(nearbyConstant("2.72")).toBe("e");
    expect(nearbyConstant("3.14")).toBe("pi");
  });

  it("is quiet for a decimal near none, and for a constant itself", () => {
    expect(nearbyConstant("1.7")).toBeNull();
    expect(nearbyConstant("2")).toBeNull();
    expect(nearbyConstant("phi")).toBeNull();
  });
});

describe("unreadableNote", () => {
  it("answers the constants that are out of range", () => {
    expect(unreadableNote("tau")).toMatch(/π, which is in/u);
    expect(unreadableNote(" τ ")).toMatch(/π, which is in/u);
    expect(unreadableNote("i")).toMatch(/Imaginary/u);
    expect(unreadableNote("∞")).toMatch(/Try 4/u);
  });

  it("says why a number is no base", () => {
    expect(unreadableNote("0")).toMatch(/worth nothing/u);
    expect(unreadableNote("-2")).toMatch(/negative/u);
    expect(unreadableNote("0.5")).toMatch(/Under 1/u);
    expect(unreadableNote("5")).toMatch(/too fast/u);
    expect(unreadableNote("1.555")).toMatch(/2 decimal places at most/u);
  });

  it("explains what a base is when the text is nothing it knows", () => {
    expect(unreadableNote("banana")).toMatch(/^A base is a decimal from 1 to 4/u);
  });
});
