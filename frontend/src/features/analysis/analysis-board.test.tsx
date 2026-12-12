import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { createGame, parseSquare, type Square } from "@poe2/rules";

import type { CandidateMarks, CandidatePlacementGroup } from "../../board/engine-candidate.ts";
import { BoardMarksProvider } from "../board-marks/board-marks-provider.tsx";
import { DisplaySettingsProvider } from "../display-settings/display-settings-provider.tsx";
import { DEFAULT_DISPLAY_SETTINGS } from "../display-settings/display-settings.ts";
import { AnalysisBoard } from "./analysis-board.tsx";

function square(notation: string): Square {
  const parsed = parseSquare(notation);
  if (parsed === null) {
    throw new RangeError(notation);
  }
  return parsed;
}

const GROUPS: readonly CandidatePlacementGroup[] = [
  { rank: 1, squares: [square("d4"), square("e4")] },
  { rank: 2, squares: [square("c3")] },
];

function renderBoard({
  candidateMarks = "corner",
  squareGains = false,
  onPlay = vi.fn(),
}: {
  candidateMarks?: CandidateMarks;
  squareGains?: boolean;
  onPlay?: (square: Square) => void;
} = {}) {
  return render(
    <DisplaySettingsProvider
      storage={{
        read: () => ({ ...DEFAULT_DISPLAY_SETTINGS, candidateMarks }),
        write: () => undefined,
      }}
    >
      <BoardMarksProvider
        storage={{
          read: () => ({ runValues: false, squareGains }),
          write: () => undefined,
        }}
      >
        <AnalysisBoard
          game={createGame()}
          candidateGroups={GROUPS}
          selectedRank={1}
          onPlay={onPlay}
        />
      </BoardMarksProvider>
    </DisplaySettingsProvider>,
  );
}

function cell(notation: string): HTMLElement {
  return screen.getByRole("gridcell", { name: new RegExp(`^${notation},`, "u") });
}

describe("AnalysisBoard engine candidates", () => {
  it("labels ranked equivalent placements without making the board read-only", async () => {
    const onPlay = vi.fn();
    renderBoard({ onPlay });

    const d4 = screen.getByRole("gridcell", {
      name: /d4, empty, play for Player 1, engine candidate rank 1, selected candidate/u,
    });
    expect(screen.getByRole("gridcell", { name: /e4.+engine candidate rank 1/u })).toBeVisible();
    expect(screen.getByRole("gridcell", { name: /c3.+engine candidate rank 2/u })).toBeVisible();

    await userEvent.click(d4);
    expect(onPlay).toHaveBeenCalledWith(square("d4"));
  });

  it("keeps each square's gain beside a corner mark", () => {
    renderBoard({ squareGains: true });

    expect(cell("d4")).toHaveTextContent(/^\d+$/u);
    expect(cell("a1")).toHaveTextContent(/^\d+$/u);
  });

  it("lays a full-square mark over the gain, which stays in the square's name", async () => {
    const onPlay = vi.fn();
    const view = renderBoard({ candidateMarks: "square", squareGains: true, onPlay });

    expect(view.container.querySelectorAll(".engine-candidate-square")).toHaveLength(3);
    expect(cell("d4")).toHaveTextContent("");
    expect(cell("c3")).toHaveTextContent("");
    expect(cell("d4")).toHaveAccessibleName(/worth \d+/u);
    expect(cell("a1")).toHaveTextContent(/^\d+$/u);

    await userEvent.click(cell("d4"));
    expect(onPlay).toHaveBeenCalledWith(square("d4"));
  });
});
