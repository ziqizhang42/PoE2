import { describe, expect, it } from "vitest";

import { describeMargin, resultFor } from "./outcome.ts";

const AT = "2026-08-04T10:30:00.000Z";

describe("resultFor", () => {
  it("reads a win, a loss and a draw from either seat", () => {
    const won = { reason: "board_full", winner: 1, finishedAt: AT } as const;
    const drawn = { reason: "board_full", winner: null, finishedAt: AT } as const;

    expect(resultFor(won, 1)).toBe("won");
    expect(resultFor(won, 2)).toBe("lost");
    expect(resultFor(drawn, 1)).toBe("drew");
    expect(resultFor(drawn, 2)).toBe("drew");
  });
});

describe("describeMargin", () => {
  it("says a draw finished level rather than naming a margin", () => {
    expect(
      describeMargin(
        { reason: "board_full", winner: null, finishedAt: AT },
        { playerOne: 20, playerTwo: 12 },
        16,
      ),
    ).toBe("level after the handicap");
  });
});
