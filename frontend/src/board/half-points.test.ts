import { beforeEach, describe, expect, it } from "vitest";

import { formatGain, formatHalfPoints, formatPoints, setHalfPointStyle } from "./half-points.ts";

describe("formatHalfPoints", () => {
  // Each test sets out from the fractions; the decimals have a test of their own.
  beforeEach(() => {
    setHalfPointStyle("fraction");
  });

  it("keeps the fraction rather than rounding it away", () => {
    expect(formatHalfPoints(1)).toBe("½");
    expect(formatHalfPoints(2)).toBe("1");
    expect(formatHalfPoints(7)).toBe("3½");
    expect(formatHalfPoints(-7)).toBe("3½");
    expect(formatHalfPoints(0)).toBe("0");
  });

  it("writes a margin that is no whole number of half points to two places", () => {
    expect(formatHalfPoints(4.5)).toBe("2.25");
    expect(formatHalfPoints(-0.5)).toBe("0.25");
  });

  it("writes a half as a decimal once that style is chosen, and whole points as ever", () => {
    setHalfPointStyle("decimal");

    expect(formatHalfPoints(1)).toBe("0.5");
    expect(formatHalfPoints(7)).toBe("3.5");
    expect(formatHalfPoints(-7)).toBe("3.5");
    expect(formatHalfPoints(2)).toBe("1");
    expect(formatHalfPoints(0)).toBe("0");
    expect(formatHalfPoints(4.5)).toBe("2.25");
    expect(formatPoints(5.5)).toBe("5.5");
    expect(formatGain(1.5)).toBe("1.5");
    expect(formatGain(-0.5)).toBe("−0.5");

    setHalfPointStyle("fraction");
    expect(formatHalfPoints(7)).toBe("3½");
  });
});

describe("formatPoints", () => {
  // Each test sets out from the fractions; the decimals have a test of their own.
  beforeEach(() => {
    setHalfPointStyle("fraction");
  });

  it("writes whole and half points as ever", () => {
    expect(formatPoints(8)).toBe("8");
    expect(formatPoints(5.5)).toBe("5½");
    expect(formatPoints(-0.5)).toBe("½");
    expect(formatPoints(0)).toBe("0");
  });

  it("writes other fractions to two places, without a trailing zero", () => {
    expect(formatPoints(Math.E ** 2)).toBe("7.39");
    expect(formatPoints(2.25)).toBe("2.25");
    expect(formatPoints(3.1)).toBe("3.1");
    expect(formatPoints(5.0625)).toBe("5.06");
  });

  it("does not round a sliver down to nothing, or a near-whole away from whole", () => {
    expect(formatPoints(0.004)).toBe("<0.01");
    expect(formatPoints(2.999)).toBe("3");
    expect(formatPoints(1.78e-15)).toBe("<0.01");
  });
});

describe("formatGain", () => {
  // Each test sets out from the fractions; the decimals have a test of their own.
  beforeEach(() => {
    setHalfPointStyle("fraction");
  });

  it("writes whole and half points as ever", () => {
    expect(formatGain(16)).toBe("16");
    expect(formatGain(1.5)).toBe("1½");
  });

  it("writes other gains to one place, and a loss with a minus sign", () => {
    expect(formatGain(2.718)).toBe("2.7");
    expect(formatGain(0.25)).toBe("0.3");
    expect(formatGain(-1)).toBe("−1");
    expect(formatGain(-0.38)).toBe("−0.4");
  });

  it("does not sign a gain that rounds to nothing", () => {
    expect(formatGain(-0.01)).toBe("0");
  });
});
