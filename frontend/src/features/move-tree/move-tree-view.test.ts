import { describe, expect, it } from "vitest";

import { formatSquare, parseSquare, type Square } from "@poe2/rules";

import { addLine, moveTree } from "./move-tree.ts";
import { moveTreeRows, type InlineItem, type TreeRow } from "./move-tree-view.ts";

function moves(notation: string): Square[] {
  return notation.split(" ").map((text) => {
    const square = parseSquare(text);
    if (square === null) {
      throw new RangeError(`${text} is not a square`);
    }
    return square;
  });
}

/** Rows as text: "1 d4 a1", "2 e4 …", "  2. g7 b7 (3. c7)". */
function read(rows: readonly TreeRow[]): string[] {
  const inline = (items: readonly InlineItem[]): string =>
    items
      .map((item) =>
        item.kind === "move"
          ? `${item.number ?? ""}${item.number === null ? "" : " "}${formatSquare(item.move.path.at(-1) ?? { row: 0, col: 0 })}`
          : `(${inline(item.items)})`,
      )
      .join(" ");
  return rows.flatMap((row) =>
    row.kind === "turn"
      ? [
          [
            String(row.turn),
            row.first === "gap" ? "…" : formatSquare(row.first.path.at(-1) ?? { row: 0, col: 0 }),
            row.second === null
              ? ""
              : row.second === "gap"
                ? "…"
                : formatSquare(row.second.path.at(-1) ?? { row: 0, col: 0 }),
          ]
            .join(" ")
            .trimEnd(),
        ]
      : row.lines.map((line) => `  ${inline(line)}`),
  );
}

describe("laying out a move tree", () => {
  it("shows a single line as numbered turns", () => {
    expect(read(moveTreeRows(addLine(moveTree(), [], moves("d4 a1 e4"))))).toEqual([
      "1 d4 a1",
      "2 e4",
    ]);
  });

  it("splits a turn around Player 1's alternatives", () => {
    let tree = addLine(moveTree(), [], moves("d4 a1 e4 a2 f4"));
    tree = addLine(tree, moves("d4 a1"), moves("g7 b7"));

    expect(read(moveTreeRows(tree))).toEqual(["1 d4 a1", "2 e4 …", "  2. g7 b7", "2 … a2", "3 f4"]);
  });

  it("lists Player 2's alternatives after the turn", () => {
    let tree = addLine(moveTree(), [], moves("d4 a1 e4"));
    tree = addLine(tree, moves("d4"), moves("g7 c3"));

    expect(read(moveTreeRows(tree))).toEqual(["1 d4 a1", "  1… g7 2. c3", "2 e4"]);
  });

  it("nests branches within a branch in parentheses and renumbers after them", () => {
    let tree = addLine(moveTree(), [], moves("d4 a1"));
    tree = addLine(tree, [], moves("c3 b3 e4 a2"));
    tree = addLine(tree, moves("c3 b3"), moves("f4"));
    tree = addLine(tree, moves("c3 b3 e4"), moves("g7"));

    expect(read(moveTreeRows(tree))).toEqual([
      "1 d4 …",
      "  1. c3 b3 2. e4 (2. f4) 2… a2 (2… g7)",
      "1 … a1",
    ]);
  });
});
