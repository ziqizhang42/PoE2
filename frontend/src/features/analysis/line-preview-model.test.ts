import { describe, expect, it } from "vitest";

import { parseSquare, PLAYER_ONE, PLAYER_TWO, STANDARD_VARIANT, type Square } from "@poe2/rules";

import { pieceAt } from "../../board/board-model.ts";
import { linePreviewPosition, placePopover } from "./line-preview-model.ts";

function squares(...notation: string[]): Square[] {
  return notation.map((text) => {
    const square = parseSquare(text);
    if (square === null) {
      throw new Error(`bad square ${text}`);
    }
    return square;
  });
}

describe("the position an engine line reaches", () => {
  const root = squares("d4", "a1");
  const line = squares("e4", "a2", "f4");

  it("plays the line through the hovered move on top of the analyzed position", () => {
    const preview = linePreviewPosition(STANDARD_VARIANT, root, line, 1);

    expect(preview?.lineMoves).toEqual(squares("e4", "a2"));
    expect(preview?.frame.ply).toBe(4);
    const board = preview?.frame.board;
    if (board === undefined) {
      throw new Error("expected a preview");
    }
    expect(pieceAt(board, squares("e4")[0] ?? { row: 0, col: 0 })).toBe(PLAYER_ONE);
    expect(pieceAt(board, squares("a2")[0] ?? { row: 0, col: 0 })).toBe(PLAYER_TWO);
    expect(pieceAt(board, squares("f4")[0] ?? { row: 0, col: 0 })).toBe(null);
  });

  it("previews nothing for a move outside the line", () => {
    expect(linePreviewPosition(STANDARD_VARIANT, root, line, 3)).toBe(null);
    expect(linePreviewPosition(STANDARD_VARIANT, root, line, -1)).toBe(null);
  });

  it("previews nothing when the line no longer fits the position", () => {
    // A report that outlived its position may replay onto an occupied square.
    expect(linePreviewPosition(STANDARD_VARIANT, root, squares("a1", "b1"), 0)).toBe(null);
  });
});

describe("where the preview floats", () => {
  const viewport = { width: 1_000, height: 800 };
  const popover = { width: 200, height: 240 };

  it("centers above the hovered move with its arrow on the move", () => {
    const placement = placePopover(
      { top: 400, left: 490, width: 20, height: 18 },
      popover,
      viewport,
    );

    expect(placement).toEqual({ top: 152, left: 400, side: "above", arrowLeft: 100 });
  });

  it("drops below the move when the viewport has no room above", () => {
    const placement = placePopover(
      { top: 60, left: 490, width: 20, height: 18 },
      popover,
      viewport,
    );

    expect(placement.side).toBe("below");
    expect(placement.top).toBe(86);
  });

  it("stays inside the viewport near either edge, keeping the arrow on the move", () => {
    const left = placePopover({ top: 400, left: 4, width: 20, height: 18 }, popover, viewport);
    const right = placePopover({ top: 400, left: 976, width: 20, height: 18 }, popover, viewport);

    expect(left.left).toBe(8);
    expect(left.arrowLeft).toBe(12);
    expect(right.left).toBe(792);
    expect(right.arrowLeft).toBe(188);
  });
});
