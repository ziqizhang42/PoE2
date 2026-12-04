import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { allSquares, formatSquare } from "@poe2/rules";

import {
  createFakeAuthClient,
  createFakeMotionPreference,
  createTestRuntime,
  type TestRuntime,
} from "../../test/fakes.ts";
import { engineSuccess, EngineWorkerProbe, installEngineWorkerProbe } from "../../test/engine.ts";
import { renderApp } from "../../test/render.tsx";
import { ANALYSIS_TIME_CHOICES } from "./analysis-settings.ts";

function runtime() {
  return createTestRuntime({
    authClient: createFakeAuthClient({ fetchSession: async () => null }),
  });
}

async function openAnalysis(path = "/analysis"): Promise<void> {
  renderApp(runtime(), path);
  await screen.findByRole("heading", { name: "Analysis board", level: 1 });
}

function square(name: string): HTMLElement {
  return screen.getByRole("gridcell", { name: new RegExp(`^${name},`, "u") });
}

type EngineMove = NonNullable<Parameters<typeof engineSuccess>[0]>;

/** Opens the board, turns the engine on, and has it report one line. */
async function openWithEngineLine(
  app: TestRuntime,
  path: string,
  line: readonly [EngineMove, ...EngineMove[]],
): Promise<void> {
  renderApp(app, path);
  await screen.findByRole("heading", { name: "Analysis board", level: 1 });
  await userEvent.click(screen.getByRole("switch", { name: "Engine" }));
  await waitFor(() => {
    expect(EngineWorkerProbe.instances).toHaveLength(1);
  });
  const worker = EngineWorkerProbe.instances[0];
  const requestId = worker?.posted[0]?.requestId;
  if (worker === undefined || requestId === undefined) {
    throw new Error("The engine Worker did not receive an analysis request.");
  }
  const [first] = line;
  act(() => {
    worker.emit({ type: "started", requestId });
    worker.emit({
      type: "progress",
      requestId,
      update: {
        ...engineSuccess(first, 4),
        principalVariation: [...line],
        lines: [
          {
            rank: 1,
            move: first,
            equivalentMoves: [first],
            evaluationHalfPoints: 4,
            principalVariation: [...line],
          },
        ],
      },
      elapsedMs: 250,
    });
  });
  await screen.findByRole("group", { name: "Line 1 moves" });
}

describe("analysis page", () => {
  it("is a public, local board with analysis ready to start", async () => {
    await openAnalysis();

    expect(document.title).toBe("Analysis — PoE2");
    expect(screen.queryByText(/Build a legal position/u)).not.toBeInTheDocument();
    expect(screen.getByRole("gridcell", { name: /^d4, empty/u })).toBeInTheDocument();
    expect(screen.getAllByRole("gridcell")).toHaveLength(49);
    const engineCard = screen.getByRole("region", { name: "Engine" });
    expect(engineCard).not.toHaveTextContent(/not connected/u);
    expect(screen.getByRole("switch", { name: "Engine" })).not.toBeChecked();
    expect(within(engineCard).queryByText(/^(?:On|Off)$/u)).not.toBeInTheDocument();
    const scorePanel = screen.getByRole("region", { name: "Score" });
    expect(scorePanel).not.toHaveTextContent(/ahead|after move/u);
    expect(within(scorePanel).getByText("Player 1")).toBeInTheDocument();
    expect(within(scorePanel).getByText("Player 2")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Board score" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Engine evaluation" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Engine settings" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(screen.queryByRole("combobox", { name: "Candidate lines" })).not.toBeInTheDocument();
    expect(screen.queryByText(/While on, analysis follows/u)).not.toBeInTheDocument();
    const timeline = screen.getByRole("group", { name: "Evaluation timeline" });
    expect(within(engineCard).getByRole("switch", { name: "Engine" })).toBeInTheDocument();
    expect(within(engineCard).getByRole("button", { name: "Engine settings" })).toBeInTheDocument();
    expect(within(timeline).queryAllByRole("button")).toHaveLength(0);
    expect(within(timeline).queryByRole("switch", { name: "Engine" })).not.toBeInTheDocument();
    expect(
      within(timeline).queryByRole("button", { name: "Engine settings" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Analysis" })).toHaveAttribute("href", "/analysis");
  });

  it("lets the analysis settings be prepared before a search", async () => {
    await openAnalysis();
    await userEvent.click(screen.getByRole("button", { name: "Engine settings" }));
    const dialog = screen.getByRole("dialog", { name: "Engine settings" });
    const candidates = within(dialog).getByRole("combobox", { name: "Candidate lines" });
    const live = within(dialog).getByRole("slider", { name: "Live analysis time" });
    const game = within(dialog).getByRole("slider", { name: "Game analysis time per move" });

    expect(dialog).toBeInTheDocument();
    await userEvent.selectOptions(candidates, "5");
    fireEvent.change(live, { target: { value: String(ANALYSIS_TIME_CHOICES.length - 1) } });
    fireEvent.change(game, { target: { value: "4" } });
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(screen.queryByRole("dialog", { name: "Engine settings" })).not.toBeInTheDocument();
    expect(screen.getByText("5 lines · Live 12 hr · Game 20 sec/move")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Engine settings" })).toHaveAttribute(
      "title",
      "Engine settings: 5 lines · Live 12 hr · Game 20 sec/move",
    );
  });

  it("shows engine evaluations and candidate lines automatically when they become available", async () => {
    const restoreWorker = installEngineWorkerProbe();

    try {
      await openAnalysis("/analysis?moves=d4,a1");
      const timeline = screen.getByRole("group", { name: "Evaluation timeline" });
      expect(
        within(timeline).queryByRole("img", { name: /Engine evaluation after each move/u }),
      ).not.toBeInTheDocument();

      await userEvent.click(screen.getByRole("switch", { name: "Engine" }));
      await waitFor(() => {
        expect(EngineWorkerProbe.instances).toHaveLength(1);
      });
      const worker = EngineWorkerProbe.instances[0];
      const requestId = worker?.posted[0]?.requestId;
      if (worker === undefined || requestId === undefined) {
        throw new Error("The engine Worker did not receive an analysis request.");
      }

      act(() => {
        worker.emit({ type: "started", requestId });
        worker.emit({
          type: "progress",
          requestId,
          update: engineSuccess("e4", 4),
          elapsedMs: 250,
        });
      });

      expect(
        await within(timeline).findByRole("img", { name: /Engine evaluation after each move/u }),
      ).toHaveAccessibleName(/1 of 3 positions analyzed/u);
      expect(screen.getByRole("slider", { name: "Position after ply" })).toHaveAttribute(
        "aria-valuetext",
        expect.stringContaining("engine evaluation +2") as never,
      );
      expect(screen.getByRole("gridcell", { name: /e4.+engine candidate rank 1/u })).toBeVisible();
      expect(screen.queryByRole("button", { name: "Engine evaluation" })).not.toBeInTheDocument();
    } finally {
      restoreWorker();
    }
  });

  it("plays a clicked engine line onto the board a move at a time, then searches its end", async () => {
    const restoreWorker = installEngineWorkerProbe();
    const app = runtime();

    try {
      await openWithEngineLine(app, "/analysis?moves=d4,a1", ["e4", "a2", "f4"]);

      await userEvent.click(
        screen.getByRole("button", { name: "Play line 1 through a2, move 2 of 3" }),
      );

      // The first move answers the click at once; the search waits for the end.
      expect(window.location.search).toBe("?moves=d4,a1,e4");
      expect(screen.getByText("Searching this position…")).toBeInTheDocument();
      expect(EngineWorkerProbe.instances).toHaveLength(1);

      act(() => {
        app.clock.fire();
      });

      expect(window.location.search).toBe("?moves=d4,a1,e4,a2");
      expect(
        screen.getByRole("gridcell", { name: /a2, Player 2, last move/u }),
      ).toBeInTheDocument();
      // The rest of the engine line stays ahead, one redo away.
      expect(screen.getByRole("button", { name: "Redo f4" })).toBeEnabled();
      await waitFor(() => {
        expect(EngineWorkerProbe.instances).toHaveLength(2);
      });
      expect(EngineWorkerProbe.instances[1]?.posted[0]?.request.moves).toEqual([
        "d4",
        "a1",
        "e4",
        "a2",
      ]);
    } finally {
      restoreWorker();
    }
  });

  it("jumps straight to the clicked move when motion is reduced", async () => {
    const restoreWorker = installEngineWorkerProbe();
    const app = createTestRuntime({
      authClient: createFakeAuthClient({ fetchSession: async () => null }),
      motion: createFakeMotionPreference(true),
    });

    try {
      await openWithEngineLine(app, "/analysis?moves=d4,a1", ["e4", "a2", "f4"]);

      await userEvent.click(
        screen.getByRole("button", { name: "Play line 1 through a2, move 2 of 3" }),
      );

      expect(window.location.search).toBe("?moves=d4,a1,e4,a2");
      expect(app.clock.pending()).toHaveLength(0);
    } finally {
      restoreWorker();
    }
  });

  it("stops a line that is playing out when a move is made by hand", async () => {
    const restoreWorker = installEngineWorkerProbe();
    const app = runtime();

    try {
      await openWithEngineLine(app, "/analysis", ["d4", "a1", "e4"]);

      await userEvent.click(
        screen.getByRole("button", { name: "Play line 1 through e4, move 3 of 3" }),
      );
      expect(window.location.search).toBe("?moves=d4");

      await userEvent.click(square("g7"));
      act(() => {
        app.clock.fire();
      });

      expect(window.location.search).toBe("?moves=d4,g7");
    } finally {
      restoreWorker();
    }
  });

  it("plays legal moves and writes the current line into the URL", async () => {
    const user = userEvent.setup();
    await openAnalysis();

    await user.click(square("d4"));
    await user.click(square("a1"));

    expect(window.location.pathname).toBe("/analysis");
    expect(window.location.search).toBe("?moves=d4,a1");
    expect(screen.getByText("Player 1 to move")).toBeInTheDocument();
    expect(screen.getByRole("gridcell", { name: /a1, Player 2, last move/u })).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: /Moves/u })).getByText("d4")).toBeVisible();
  });

  it("supports undo, redo, branching, and reset", async () => {
    const user = userEvent.setup();
    await openAnalysis("/analysis?moves=d4,a1,e4");

    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(window.location.search).toBe("?moves=d4,a1");
    expect(screen.getByRole("button", { name: "Redo e4" })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "Redo e4" }));
    expect(window.location.search).toBe("?moves=d4,a1,e4");

    await user.click(screen.getByRole("button", { name: "Undo" }));
    await user.click(square("g7"));
    expect(window.location.search).toBe("?moves=d4,a1,g7");
    expect(screen.getByRole("button", { name: "Redo" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Reset" }));
    expect(window.location.pathname).toBe("/analysis");
    expect(window.location.search).toBe("");
    expect(screen.getByText("Nothing has been played yet.")).toBeInTheDocument();
  });

  it("walks one linear line with Left and Right Arrow and replaces an abandoned future", async () => {
    const user = userEvent.setup();
    await openAnalysis("/analysis?moves=d4,a1,e4,a2");
    const timeline = screen.getByRole("slider", { name: "Position after ply" });

    expect(timeline).toHaveValue("4");
    expect(timeline).toHaveAttribute("max", "4");

    fireEvent.keyDown(document, { key: "ArrowLeft" });
    expect(window.location.search).toBe("?moves=d4,a1,e4");
    expect(timeline).toHaveValue("3");
    expect(timeline).toHaveAttribute("max", "4");

    fireEvent.keyDown(document, { key: "ArrowLeft" });
    fireEvent.keyDown(document, { key: "ArrowRight" });
    expect(window.location.search).toBe("?moves=d4,a1,e4");

    fireEvent.keyDown(document, { key: "ArrowLeft" });
    await user.click(square("g7"));
    expect(window.location.search).toBe("?moves=d4,a1,g7");
    expect(timeline).toHaveValue("3");
    expect(timeline).toHaveAttribute("max", "3");
    expect(screen.getByRole("button", { name: "Redo" })).toBeDisabled();

    expect(square("g7")).not.toHaveFocus();
    await user.keyboard("{ArrowLeft}");
    expect(window.location.search).toBe("?moves=d4,a1");
    await user.keyboard("{ArrowRight}");
    expect(window.location.search).toBe("?moves=d4,a1,g7");
  });

  it("loads shared positions and safely rejects an illegal one", async () => {
    const user = userEvent.setup();
    await openAnalysis("/analysis?moves=D4%2Ca1");

    expect(screen.getByRole("gridcell", { name: /d4, Player 1/u })).toBeInTheDocument();
    expect(screen.getByRole("gridcell", { name: /a1, Player 2, last move/u })).toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "Analysis" }));
    await waitFor(() => {
      expect(screen.getByText("Nothing has been played yet.")).toBeInTheDocument();
    });

    window.history.pushState({}, "", "/analysis?moves=d4,d4");
    window.dispatchEvent(new PopStateEvent("popstate"));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("could not be read");
    });
    expect(screen.getByText("Nothing has been played yet.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Reset" }));
    expect(window.location.search).toBe("");
  });

  it("uses the shared roving keyboard controls to place a move", async () => {
    const user = userEvent.setup();
    await openAnalysis();
    const d4 = square("d4");
    d4.focus();

    await user.keyboard("{ArrowRight}{Enter}");

    expect(screen.getByRole("gridcell", { name: /e4, Player 1, last move/u })).toBeInTheDocument();
    expect(window.location.search).toBe("?moves=e4");
  });

  it("copies a canonical link for the current position", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async () => {});
    const descriptor = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    try {
      await openAnalysis("/analysis?moves=d4,a1");
      await user.click(screen.getByRole("button", { name: "Copy position link" }));

      expect(writeText).toHaveBeenCalledWith(
        new URL("/analysis?moves=d4,a1", window.location.origin).href,
      );
      expect(screen.getByRole("status")).toHaveTextContent("Position link copied");
    } finally {
      if (descriptor === undefined) {
        Reflect.deleteProperty(navigator, "clipboard");
      } else {
        Object.defineProperty(navigator, "clipboard", descriptor);
      }
    }
  });

  it("treats a full imported line as terminal without asking an engine for a move", async () => {
    const history = allSquares().map(formatSquare).join(",");
    await openAnalysis(`/analysis?moves=${history}`);

    expect(screen.getByText("Board full")).toBeInTheDocument();
    expect(screen.getByText(/no next move to analyze/u)).toBeInTheDocument();
    const engine = screen.getByRole("switch", { name: "Engine" });
    expect(engine).toBeEnabled();
    await userEvent.click(engine);
    expect(engine).toBeChecked();
    expect(screen.getByRole("grid")).toHaveAttribute("aria-readonly", "true");
    expect(screen.getAllByRole("gridcell").every((cell) => cell.ariaDisabled === "true")).toBe(
      true,
    );
  });
});
