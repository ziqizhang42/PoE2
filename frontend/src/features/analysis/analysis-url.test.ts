import { describe, expect, it } from "vitest";

import { allSquares, formatSquare, STANDARD_VARIANT } from "@poe2/rules";

import { analysisPath, readAnalysisUrl } from "./analysis-url.ts";

describe("analysis position URLs", () => {
  it("keeps an empty position at the plain route", () => {
    expect(analysisPath(STANDARD_VARIANT, [])).toBe("/analysis");
    expect(readAnalysisUrl("")).toEqual({ ok: true, variant: STANDARD_VARIANT, moves: [] });
  });

  it("round-trips a move history in readable notation", () => {
    const moves = allSquares().slice(0, 3);
    const path = analysisPath(STANDARD_VARIANT, moves);
    const decoded = readAnalysisUrl(path.slice(path.indexOf("?")));

    expect(path).toBe("/analysis?moves=a1,b1,c1");
    expect(decoded.ok && decoded.moves.map(formatSquare)).toEqual(["a1", "b1", "c1"]);
  });

  it("accepts encoded separators and canonicalizes uppercase files", () => {
    const decoded = readAnalysisUrl("?moves=D4%2Ca1");

    expect(decoded.ok && decoded.moves.map(formatSquare)).toEqual(["d4", "a1"]);
  });

  it.each([
    ["?moves=d4,d4", "not legal"],
    ["?moves=h1", "not a square on the 7×7 board"],
    ["?moves=d4,,a1", "Move 2"],
    ["?moves=d4&moves=a1", "more than one move history"],
  ])("rejects an untrusted position in %s", (search, message) => {
    const decoded = readAnalysisUrl(search);

    expect(decoded.ok).toBe(false);
    expect(decoded.ok ? "" : decoded.message).toContain(message);
  });

  it("rejects a history longer than the board before replaying it", () => {
    const decoded = readAnalysisUrl(`?moves=${Array.from({ length: 50 }).fill("a1").join(",")}`);

    expect(decoded.ok).toBe(false);
    expect(decoded.ok ? "" : decoded.message).toContain("more than 49 moves");
  });

  it("names a smaller board, and leaves out its own starting handicap", () => {
    const fiveByFive = { boardSize: 5, handicapHalfPoints: 16 };
    const path = analysisPath(fiveByFive, allSquares(5).slice(0, 2));

    expect(path).toBe("/analysis?size=5&moves=a1,b1");
    expect(readAnalysisUrl(path.slice(path.indexOf("?")))).toEqual({
      ok: true,
      variant: fiveByFive,
      moves: allSquares(5).slice(0, 2),
    });
  });

  it("writes any other handicap in points, halves included", () => {
    expect(analysisPath({ boardSize: 7, handicapHalfPoints: 0 }, [])).toBe("/analysis?handicap=0");
    expect(analysisPath({ boardSize: 5, handicapHalfPoints: 11 }, [])).toBe(
      "/analysis?size=5&handicap=5.5",
    );
    expect(readAnalysisUrl("?size=5&handicap=5.5")).toMatchObject({
      ok: true,
      variant: { boardSize: 5, handicapHalfPoints: 11 },
    });
    expect(readAnalysisUrl("?handicap=20")).toMatchObject({
      variant: { boardSize: 7, handicapHalfPoints: 40 },
    });
  });

  it("names a base other than 2 in its written form", () => {
    const golden = { boardSize: 9, handicapHalfPoints: 11, base: "phi" };
    const path = analysisPath(golden, allSquares(9).slice(0, 2));

    expect(path).toBe("/analysis?size=9&base=phi&moves=a1,b1");
    expect(readAnalysisUrl(path.slice(path.indexOf("?")))).toEqual({
      ok: true,
      variant: golden,
      moves: allSquares(9).slice(0, 2),
    });
    expect(analysisPath({ boardSize: 7, handicapHalfPoints: 0, base: "1.7" }, [])).toBe(
      "/analysis?handicap=0&base=1.7",
    );
    expect(readAnalysisUrl("?base=2")).toEqual({ ok: true, variant: STANDARD_VARIANT, moves: [] });
  });

  it("opens the board a link names when only its base cannot be read", () => {
    expect(readAnalysisUrl("?size=5&base=tau")).toEqual({
      ok: false,
      variant: { boardSize: 5, handicapHalfPoints: 16 },
      message: "Unsupported base.",
    });
  });

  it("reads squares against the board the link names", () => {
    expect(readAnalysisUrl("?size=5&moves=e5").ok).toBe(true);
    expect(readAnalysisUrl("?size=5&moves=f1")).toMatchObject({
      ok: false,
      variant: { boardSize: 5 },
      message: expect.stringContaining("5×5") as unknown,
    });
    expect(readAnalysisUrl("?size=11&moves=k11")).toMatchObject({ ok: true });
  });

  it.each([
    ["?size=6", "board size"],
    ["?size=13", "board size"],
    ["?size=5&size=7", "board size"],
    ["?size=05x", "board size"],
    ["?handicap=20.5", "handicap"],
    ["?handicap=-1", "handicap"],
    ["?handicap=5.25", "handicap"],
    ["?base=1.50", "base"],
    ["?base=golden", "base"],
    ["?base=5", "base"],
    ["?base=phi&base=e", "base"],
  ])("refuses settings it does not play in %s", (search, message) => {
    const decoded = readAnalysisUrl(search);

    expect(decoded.ok).toBe(false);
    expect(decoded.ok ? "" : decoded.message).toContain(message);
  });
});
