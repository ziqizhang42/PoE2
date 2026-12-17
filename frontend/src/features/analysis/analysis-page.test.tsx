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
import { chooseCandidateLines } from "../../test/candidate-lines.ts";
import {
  DEFAULT_DISPLAY_SETTINGS,
  DISPLAY_SETTINGS_STORAGE_KEY,
} from "../display-settings/display-settings.ts";
import { ANALYSIS_TIME_CHOICES, DEFAULT_ENGINE_SETTINGS } from "./analysis-settings.ts";
import { DEFAULT_MCTS_NET, DEFAULT_NET } from "./engine-nets.ts";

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
            exact: false,
          },
        ],
      },
      elapsedMs: 250,
    });
  });
  await screen.findByRole("group", { name: "Line 1 moves" });
}

async function openBoardSettings(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.click(screen.getByRole("button", { name: "Board settings" }));
  expect(screen.getByRole("dialog", { name: "Board settings" })).toBeInTheDocument();
}

function treeMove(name: string): HTMLElement {
  return within(screen.getByRole("group", { name: "Explored moves" })).getByRole("button", {
    name,
  });
}

function treeMoveNames(): string[] {
  return within(screen.getByRole("group", { name: "Explored moves" }))
    .getAllByRole("button")
    .map((move) => move.getAttribute("aria-label") ?? "");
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
    expect(screen.queryByRole("button", { name: /^Candidate lines/u })).not.toBeInTheDocument();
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
    const live = within(dialog).getByRole("slider", { name: "Live analysis" });
    const game = within(dialog).getByRole("slider", { name: "Game analysis" });

    expect(dialog).toBeInTheDocument();
    await chooseCandidateLines({ count: 5 });
    fireEvent.change(live, { target: { value: String(ANALYSIS_TIME_CHOICES.length - 1) } });
    fireEvent.change(game, { target: { value: "4" } });
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(screen.queryByRole("dialog", { name: "Engine settings" })).not.toBeInTheDocument();
    // The card shows the search and its net; the rest is the settings button's title.
    expect(screen.getByText(`Minimax · ${DEFAULT_NET}`)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Engine settings" })).toHaveAttribute(
      "title",
      `Engine settings: Minimax · ${DEFAULT_NET} · 5 lines · Live 12 hr · Game 20 sec/move`,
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

  it("draws an engine move as a ghost piece over its gain, or in the corner once the settings ask", async () => {
    const restoreWorker = installEngineWorkerProbe();

    try {
      await openWithEngineLine(runtime(), "/analysis?moves=d4,a1", ["e4", "a2", "f4"]);
      expect(square("e4")).toHaveTextContent("");
      expect(square("e4")).toHaveAccessibleName(/worth 1 point, engine candidate rank 1/u);
      expect(square("e5")).toHaveTextContent(/^\d+$/u);
      expect(document.querySelector(".engine-candidate-ghost")).toHaveTextContent("+2");

      await userEvent.click(screen.getByRole("button", { name: "Settings" }));
      await userEvent.click(screen.getByRole("switch", { name: "Engine move evaluations" }));
      expect(document.querySelector(".engine-candidate-ghost")).toHaveTextContent("1");
      await userEvent.click(screen.getByRole("radio", { name: "Corner" }));
      // A corner badge has no room for an evaluation.
      expect(
        screen.queryByRole("switch", { name: "Engine move evaluations" }),
      ).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Done" }));

      expect(square("e4")).toHaveTextContent(/^\d+$/u);
      expect(document.querySelector(".engine-candidate-ghost")).toBeNull();
      expect(document.querySelector(".engine-candidate-rank[data-engine-rank]")).toHaveTextContent(
        "1",
      );
    } finally {
      restoreWorker();
    }
  });

  it("shows the search running along the edge, or as a line or a ring once the settings ask", async () => {
    const restoreWorker = installEngineWorkerProbe();

    try {
      await openAnalysis("/analysis?moves=d4,a1");
      await userEvent.click(screen.getByRole("switch", { name: "Engine" }));
      await waitFor(() => {
        expect(EngineWorkerProbe.instances).toHaveLength(1);
      });
      const worker = EngineWorkerProbe.instances[0];
      const command = worker?.posted[0];
      if (worker === undefined || command === undefined) {
        throw new Error("The engine Worker did not receive an analysis request.");
      }
      const engineCard = screen.getByRole("region", { name: "Engine" });

      act(() => {
        worker.emit({ type: "started", requestId: command.requestId });
        worker.emit({
          type: "progress",
          requestId: command.requestId,
          update: engineSuccess("e4", 2, { completedDepth: 6 }),
          elapsedMs: 300,
        });
      });
      const edge = within(engineCard).getByTestId("search-progress");
      expect(edge).toHaveAttribute("data-style", "edge");
      expect(edge).toHaveAttribute("data-search", "searching");
      expect(within(engineCard).getByText("depth")).toBeInTheDocument();

      await userEvent.click(screen.getByRole("button", { name: "Settings" }));
      const styles = within(screen.getByRole("radiogroup", { name: "Search progress" }));
      expect(styles.getByRole("radio", { name: "Edge" })).toBeChecked();
      await userEvent.click(styles.getByRole("radio", { name: "Line" }));
      expect(within(engineCard).getByTestId("search-progress")).toHaveAttribute(
        "data-style",
        "line",
      );

      // The ring holds the depth, so the depth chip goes.
      await userEvent.click(styles.getByRole("radio", { name: "Ring" }));
      expect(screen.getByTestId("search-progress-preview")).toBeInTheDocument();
      expect(within(engineCard).queryByTestId("search-progress")).not.toBeInTheDocument();
      expect(within(engineCard).getByRole("img", { name: "Depth 6" })).toHaveAttribute(
        "data-search",
        "searching",
      );
      expect(within(engineCard).queryByText("depth")).not.toBeInTheDocument();

      await userEvent.click(styles.getByRole("radio", { name: "Off" }));
      expect(screen.queryByTestId("search-progress-preview")).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Done" }));
      expect(within(engineCard).queryByTestId("search-progress")).not.toBeInTheDocument();
      expect(within(engineCard).queryByTestId("search-ring")).not.toBeInTheDocument();
      expect(window.localStorage.getItem(DISPLAY_SETTINGS_STORAGE_KEY)).toContain(
        '"searchProgress":"off"',
      );
    } finally {
      restoreWorker();
    }
  });

  it("searches by MCTS once chosen, and shows its win rate as the position's value", async () => {
    window.localStorage.setItem(
      "poe2-engine-settings",
      JSON.stringify({ ...DEFAULT_ENGINE_SETTINGS, search: "mcts" }),
    );
    const restoreWorker = installEngineWorkerProbe();

    try {
      await openAnalysis("/analysis?moves=d4,a1");
      await userEvent.click(screen.getByRole("switch", { name: "Engine" }));
      await waitFor(() => {
        expect(EngineWorkerProbe.instances).toHaveLength(1);
      });
      const worker = EngineWorkerProbe.instances[0];
      const command = worker?.posted[0];
      if (worker === undefined || command === undefined) {
        throw new Error("The engine Worker did not receive an analysis request.");
      }
      expect(command.engine.search).toBe("mcts");

      const success = engineSuccess("e4", 9);
      act(() => {
        worker.emit({ type: "started", requestId: command.requestId });
        worker.emit({
          type: "result",
          requestId: command.requestId,
          response: {
            ...success,
            lines: [{ ...success.lines[0]!, winRate: 0.62, visits: 50_000 }],
          },
          elapsedMs: 1_000,
        });
      });

      expect(await screen.findByText("expected result for Player 1")).toBeInTheDocument();
      expect(screen.getAllByText("62%").length).toBeGreaterThan(0);
      expect(
        screen.getByRole("img", { name: /Engine evaluation after each move/u }),
      ).toHaveAccessibleName(/engine expected result 62% for blue/u);
      expect(screen.getByText(`MCTS · ${DEFAULT_MCTS_NET}`)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Engine settings" })).toHaveAttribute(
        "title",
        expect.stringMatching(/ · 5 lines · ≥10% sims · /u),
      );
    } finally {
      restoreWorker();
    }
  });

  it("lists MCTS's moves by count and share of its simulations, on the board too, asking for every move", async () => {
    window.localStorage.setItem(
      "poe2-engine-settings",
      JSON.stringify({ ...DEFAULT_ENGINE_SETTINGS, search: "mcts", mctsLineShare: "3%" }),
    );
    const restoreWorker = installEngineWorkerProbe();

    try {
      await openAnalysis("/analysis?moves=d4,a1");
      await userEvent.click(screen.getByRole("switch", { name: "Engine" }));
      await waitFor(() => {
        expect(EngineWorkerProbe.instances).toHaveLength(1);
      });
      const worker = EngineWorkerProbe.instances[0];
      const command = worker?.posted[0];
      if (worker === undefined || command?.type !== "analyze") {
        throw new Error("The engine Worker did not receive an analysis request.");
      }
      // A count and a share are chosen from every move the engine gives.
      expect(command.request.multiPv).toBe(49);

      const success = engineSuccess("e4", 9, { nodes: 100_000 });
      const line = (move: EngineMove, visits: number) => ({
        ...success.lines[0]!,
        move,
        equivalentMoves: [move],
        principalVariation: [move],
        winRate: 0.6,
        visits,
      });
      act(() => {
        worker.emit({ type: "started", requestId: command.requestId });
        worker.emit({
          type: "result",
          requestId: command.requestId,
          response: {
            ...success,
            lines: [
              { ...line("e4", 80_000), rank: 1 },
              { ...line("c3", 5_000), rank: 2 },
              { ...line("f6", 2_000), rank: 3 },
              { ...line("b2", 1_500), rank: 4 },
              { ...line("b6", 1_500), rank: 5 },
              { ...line("f2", 1_500), rank: 6 },
              { ...line("g7", 1_200), rank: 7 },
              { ...line("a7", 30), rank: 8 },
            ],
          },
          elapsedMs: 1_000,
        });
      });

      // f6 had 2% of the simulations, under the 3% asked for: off the list and the board.
      expect(await screen.findByRole("button", { name: /^Line 2, / })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /^Line 3, / })).not.toBeInTheDocument();
      const markedRanks = () =>
        new Set(
          Array.from(document.querySelectorAll<HTMLElement>("[data-engine-rank]"), (mark) =>
            Number(mark.dataset["engineRank"]),
          ),
        );
      expect(markedRanks()).toEqual(new Set([1, 2]));
      expect(screen.getByRole("button", { name: "Engine settings" })).toHaveAttribute(
        "title",
        expect.stringMatching(/ · 5 lines · ≥3% sims · /u),
      );

      // Another share shows more of the same search, up to the count, without searching again.
      await userEvent.click(screen.getByRole("button", { name: "Engine settings" }));
      await chooseCandidateLines({ share: "1%" });
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      expect(await screen.findByRole("button", { name: /^Line 5, / })).toBeInTheDocument();
      expect(markedRanks()).toEqual(new Set([1, 2, 3, 4, 5]));

      // And every move past 5, still without searching again.
      await userEvent.click(screen.getByRole("button", { name: "Engine settings" }));
      await chooseCandidateLines({ count: 49 });
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      expect(await screen.findByRole("button", { name: /^Line 7, / })).toBeInTheDocument();
      expect(markedRanks()).toEqual(new Set([1, 2, 3, 4, 5, 6, 7]));
      expect(screen.getByRole("button", { name: "Engine settings" })).toHaveAttribute(
        "title",
        expect.stringMatching(/ · all lines · ≥1% sims · /u),
      );

      // And at any share, every move the engine gave, a7's 0.03% too.
      await userEvent.click(screen.getByRole("button", { name: "Engine settings" }));
      await chooseCandidateLines({ share: "any" });
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      expect(await screen.findByRole("button", { name: /^Line 8, / })).toBeInTheDocument();
      expect(markedRanks()).toEqual(new Set([1, 2, 3, 4, 5, 6, 7, 8]));
      expect(screen.getByRole("button", { name: "Engine settings" })).toHaveAttribute(
        "title",
        expect.stringMatching(/ · all lines · Live /u),
      );
      expect(worker.posted.filter((posted) => posted.type === "analyze")).toHaveLength(1);
    } finally {
      restoreWorker();
    }
  });

  it("writes every value for the side to move once the settings ask", async () => {
    window.localStorage.setItem(
      "poe2-engine-settings",
      JSON.stringify({ ...DEFAULT_ENGINE_SETTINGS, perspective: "sideToMove" }),
    );
    window.localStorage.setItem(
      "poe2-display-settings",
      JSON.stringify({ ...DEFAULT_DISPLAY_SETTINGS, candidateEvaluations: true }),
    );
    const restoreWorker = installEngineWorkerProbe();

    try {
      // Player 2 is to move.
      await openAnalysis("/analysis?moves=d4");
      await userEvent.click(screen.getByRole("switch", { name: "Engine" }));
      await waitFor(() => {
        expect(EngineWorkerProbe.instances).toHaveLength(1);
      });
      const worker = EngineWorkerProbe.instances[0];
      const command = worker?.posted[0];
      if (worker === undefined || command === undefined) {
        throw new Error("The engine Worker did not receive an analysis request.");
      }

      act(() => {
        worker.emit({ type: "started", requestId: command.requestId });
        worker.emit({
          type: "result",
          requestId: command.requestId,
          response: engineSuccess("e4", 9),
          elapsedMs: 1_000,
        });
      });

      // Player 1 leads by 4.5, so Player 2 is 4.5 behind, still in Player 1's colour.
      expect(await screen.findByText("for Player 2")).toBeInTheDocument();
      const values = screen.getAllByText("−4.5");
      expect(values.length).toBeGreaterThanOrEqual(3);
      for (const value of values) {
        expect(value).toHaveClass("text-pen-1-text");
      }
      expect(
        screen.getByRole("img", { name: /Engine evaluation after each move/u }),
      ).toHaveAccessibleName(/engine evaluation −4.5 for orange, advantage blue/u);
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
      expect(screen.getByText("Searching…")).toBeInTheDocument();
      expect(EngineWorkerProbe.instances).toHaveLength(1);

      act(() => {
        app.clock.fire();
      });

      expect(window.location.search).toBe("?moves=d4,a1,e4,a2");
      expect(
        screen.getByRole("gridcell", { name: /a2, Player 2, last move/u }),
      ).toBeInTheDocument();
      // Only the moves through the clicked one join the tree.
      expect(screen.getByRole("button", { name: "Forward" })).toBeDisabled();
      expect(treeMove("a2, move 4, Player 2")).toHaveAttribute("aria-current", "true");
      expect(screen.queryByRole("button", { name: /^f4, move 5/u })).not.toBeInTheDocument();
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
    expect(treeMove("d4, move 1, Player 1")).toBeVisible();
    expect(treeMove("a1, move 2, Player 2")).toHaveAttribute("aria-current", "true");
  });

  it("keeps every line tried in the move tree, and goes back and forward along one", async () => {
    const user = userEvent.setup();
    await openAnalysis("/analysis?moves=d4,a1,e4");

    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(window.location.search).toBe("?moves=d4,a1");
    await user.click(screen.getByRole("button", { name: "Forward e4" }));
    expect(window.location.search).toBe("?moves=d4,a1,e4");

    await user.click(screen.getByRole("button", { name: "Back" }));
    await user.click(square("g7"));
    expect(window.location.search).toBe("?moves=d4,a1,g7");
    expect(screen.getByRole("button", { name: "Forward" })).toBeDisabled();
    // The line that was replaced on the board is still in the tree.
    expect(treeMoveNames()).toEqual([
      "d4, move 1, Player 1",
      "a1, move 2, Player 2",
      "e4, move 3, Player 1",
      "g7, move 3, Player 1",
    ]);

    await user.click(treeMove("e4, move 3, Player 1"));
    expect(window.location.search).toBe("?moves=d4,a1,e4");
    fireEvent.keyDown(document, { key: "ArrowDown" });
    expect(window.location.search).toBe("?moves=d4,a1,g7");
    fireEvent.keyDown(document, { key: "ArrowUp" });
    expect(window.location.search).toBe("?moves=d4,a1,e4");
  });

  it("promotes, deletes, and clears lines in the move tree", async () => {
    const user = userEvent.setup();
    await openAnalysis("/analysis?moves=d4,a1,e4");
    await user.click(screen.getByRole("button", { name: "Back" }));
    await user.click(square("g7"));

    await user.click(screen.getByRole("button", { name: "Make main line" }));
    expect(treeMoveNames().slice(2)).toEqual(["g7, move 3, Player 1", "e4, move 3, Player 1"]);
    expect(screen.getByRole("button", { name: "Make main line" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Delete from here" }));
    expect(window.location.search).toBe("?moves=d4,a1");
    expect(treeMoveNames()).toEqual([
      "d4, move 1, Player 1",
      "a1, move 2, Player 2",
      "e4, move 3, Player 1",
    ]);

    await user.click(screen.getByRole("button", { name: "Clear" }));
    const ask = screen.getByRole("group", { name: "Clear the move tree" });
    expect(within(ask).getByRole("button", { name: "Keep" })).toHaveFocus();
    await user.click(within(ask).getByRole("button", { name: "Clear" }));

    expect(window.location.search).toBe("");
    expect(screen.getByText(/Play a move to start/u)).toBeInTheDocument();
  });

  it("keeps the move tree in this browser for the next visit", async () => {
    const user = userEvent.setup();
    const view = renderApp(runtime(), "/analysis?moves=d4,a1");
    await screen.findByRole("heading", { name: "Analysis board", level: 1 });
    await user.click(screen.getByRole("button", { name: "Back" }));
    await user.click(square("g7"));
    view.unmount();

    window.history.pushState({}, "", "/");
    await openAnalysis();

    expect(window.location.search).toBe("");
    expect(treeMoveNames()).toEqual([
      "d4, move 1, Player 1",
      "a1, move 2, Player 2",
      "g7, move 2, Player 2",
    ]);
    // The main line waits ahead of the empty board.
    expect(screen.getByRole("button", { name: "Forward d4" })).toBeEnabled();
  });

  it("walks a line with Left and Right Arrow and branches off it without losing it", async () => {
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
    expect(screen.getByRole("button", { name: "Forward" })).toBeDisabled();
    expect(treeMove("e4, move 3, Player 1")).toBeInTheDocument();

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
      expect(
        screen.queryAllByRole("gridcell", { name: /, Player [12](, last move)?$/u }),
      ).toHaveLength(0);
    });

    window.history.pushState({}, "", "/analysis?moves=d4,d4");
    window.dispatchEvent(new PopStateEvent("popstate"));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Invalid position link");
    });
    expect(
      screen.queryAllByRole("gridcell", { name: /, Player [12](, last move)?$/u }),
    ).toHaveLength(0);

    // The shared line is still in the tree, and moving on clears the warning.
    await user.click(treeMove("a1, move 2, Player 2"));
    expect(window.location.search).toBe("?moves=d4,a1");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("opens a 5×5 board from its link and has the engine solve it", async () => {
    const restoreWorker = installEngineWorkerProbe();

    try {
      await openAnalysis("/analysis?size=5&moves=c3");

      expect(screen.getAllByRole("gridcell")).toHaveLength(25);
      expect(screen.getByRole("grid")).toHaveAccessibleName(/^Analysis board, 5 by 5\. 1 of 25/u);
      expect(square("c3")).toHaveAccessibleName(/c3, Player 1, last move/u);
      expect(screen.getByText("5×5, 8-point handicap")).toBeInTheDocument();
      expect(screen.queryByText(/it is off/u)).not.toBeInTheDocument();

      await userEvent.click(screen.getByRole("switch", { name: "Engine" }));
      await waitFor(() => {
        expect(EngineWorkerProbe.instances).toHaveLength(1);
      });
      const worker = EngineWorkerProbe.instances[0];
      const command = worker?.posted[0];
      expect(command?.request).toMatchObject({
        moves: ["c3"],
        boardSize: 5,
        handicapHalfPoints: 16,
      });

      act(() => {
        worker?.emit({ type: "started", requestId: command?.requestId ?? 0 });
        worker?.emit({
          type: "progress",
          requestId: command?.requestId ?? 0,
          update: engineSuccess("b2", -4, { exact: true, nodes: 0, completedDepth: 24 }),
          elapsedMs: 0,
        });
      });

      const engineCard = screen.getByRole("region", { name: "Engine" });
      expect(await within(engineCard).findByText("exact")).toBeInTheDocument();
      expect(engineCard).not.toHaveTextContent(/nodes|depth/u);
    } finally {
      restoreWorker();
    }
  });

  it("opens a 3×3 board from its link and has the engine solve every move", async () => {
    const restoreWorker = installEngineWorkerProbe();

    try {
      await openAnalysis("/analysis?size=3&moves=b2");

      expect(screen.getAllByRole("gridcell")).toHaveLength(9);
      expect(screen.getByRole("grid")).toHaveAccessibleName(/^Analysis board, 3 by 3\. 1 of 9/u);
      expect(square("b2")).toHaveAccessibleName(/b2, Player 1, last move/u);
      expect(screen.getByText("3×3, 7-point handicap")).toBeInTheDocument();
      expect(screen.queryByText(/it is off/u)).not.toBeInTheDocument();

      await userEvent.click(screen.getByRole("switch", { name: "Engine" }));
      await waitFor(() => {
        expect(EngineWorkerProbe.instances).toHaveLength(1);
      });
      const worker = EngineWorkerProbe.instances[0];
      const command = worker?.posted[0];
      expect(command?.request).toMatchObject({
        moves: ["b2"],
        boardSize: 3,
        handicapHalfPoints: 14,
      });

      act(() => {
        worker?.emit({ type: "started", requestId: command?.requestId ?? 0 });
        worker?.emit({
          type: "result",
          requestId: command?.requestId ?? 0,
          response: engineSuccess("b1", 0, { exact: true, nodes: 0, completedDepth: 8 }),
          elapsedMs: 1_000,
        });
      });

      const engineCard = screen.getByRole("region", { name: "Engine" });
      expect(await within(engineCard).findByText("exact")).toBeInTheDocument();
      expect(engineCard).not.toHaveTextContent(/nodes|depth/u);
    } finally {
      restoreWorker();
    }
  });

  it("switches to the 3×3 board on its own handicap", async () => {
    const user = userEvent.setup();
    await openAnalysis("/analysis?moves=d4");

    await openBoardSettings(user);
    await user.click(screen.getByRole("radio", { name: "3×3" }));
    expect(screen.getByRole("slider", { name: "Player 2's handicap" })).toHaveValue("14");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(screen.getAllByRole("gridcell")).toHaveLength(9);
    });
    expect(window.location.search).toBe("?size=3");

    await user.click(square("b2"));
    expect(window.location.search).toBe("?size=3&moves=b2");
    expect(screen.getByText("0 + 7")).toBeInTheDocument();
  });

  it("has no engine for a board size it does not play", async () => {
    await openAnalysis("/analysis?size=9");

    expect(screen.getAllByRole("gridcell")).toHaveLength(81);
    expect(screen.getByRole("switch", { name: "Engine" })).toBeDisabled();
    expect(
      screen.getByText("The engine plays only 3×3, 5×5 and 7×7, so it is off on 9×9."),
    ).toBeInTheDocument();
  });

  it("stops the board at 560px until the large board is chosen in the settings", async () => {
    const user = userEvent.setup();
    await openAnalysis("/analysis?size=11");
    const frame = (): Element | null =>
      screen.getByRole("grid").closest("[class*='max-w-']") ?? null;

    expect(frame()).toHaveClass("max-w-[560px]");

    await user.click(screen.getByRole("button", { name: "Settings" }));
    await user.click(screen.getByRole("switch", { name: "Large board" }));
    await user.click(screen.getByRole("button", { name: "Done" }));

    expect(frame()).toHaveClass("max-w-[max(560px,calc(100dvh_-_7rem))]");
    expect(frame()).not.toHaveClass("max-w-[560px]");
  });

  it("analyzes a bigger board under another base without the engine", async () => {
    const user = userEvent.setup();
    await openAnalysis("/analysis?moves=d4");

    await openBoardSettings(user);
    await user.click(screen.getByRole("radio", { name: "11×11" }));
    await user.click(screen.getByRole("radio", { name: "the golden ratio" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(screen.getAllByRole("gridcell")).toHaveLength(121);
    });
    expect(window.location.search).toBe("?size=11&base=phi");
    expect(screen.getByRole("switch", { name: "Engine" })).toBeDisabled();
    expect(
      screen.getByText("The engine plays only 3×3, 5×5 and 7×7, so it is off on 11×11."),
    ).toBeInTheDocument();

    // A pair is worth φ, not 2.
    await user.click(square("f6"));
    await user.click(square("a1"));
    await user.click(square("f7"));
    expect(window.location.search).toBe("?size=11&base=phi&moves=f6,a1,f7");
    expect(screen.getByText("1.62")).toBeInTheDocument();
    expect(square("k11")).toBeInTheDocument();

    // Back on 7×7 under φ, the engine is still off, now for the base.
    await openBoardSettings(user);
    await user.click(screen.getByRole("radio", { name: "7×7" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(screen.getAllByRole("gridcell")).toHaveLength(49);
    });
    expect(window.location.search).toBe("?base=phi");
    expect(screen.getByRole("switch", { name: "Engine" })).toBeDisabled();
    expect(
      screen.getByText("The engine scores only base 2, so it is off under base φ."),
    ).toBeInTheDocument();
  });

  it("switches board size onto an empty board, and keeps the position across a handicap", async () => {
    const user = userEvent.setup();
    await openAnalysis("/analysis?moves=d4");

    await openBoardSettings(user);
    await user.click(screen.getByRole("radio", { name: "5×5" }));
    expect(screen.getByRole("slider", { name: "Player 2's handicap" })).toHaveValue("16");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(screen.getAllByRole("gridcell")).toHaveLength(25);
    });
    expect(window.location.search).toBe("?size=5");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(square("c3"));
    expect(window.location.search).toBe("?size=5&moves=c3");

    await openBoardSettings(user);
    fireEvent.change(screen.getByRole("slider", { name: "Player 2's handicap" }), {
      target: { value: "11" },
    });
    expect(screen.getByText("5.5 points")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(window.location.search).toBe("?size=5&handicap=5.5&moves=c3");
    });
    expect(square("c3")).toHaveAccessibleName(/c3, Player 1/u);
    expect(screen.getByText("0 + 5.5")).toBeInTheDocument();

    // Each size keeps its own lines: back on 7×7, the earlier line is still there.
    await openBoardSettings(user);
    await user.click(screen.getByRole("radio", { name: "7×7" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(screen.getAllByRole("gridcell")).toHaveLength(49);
    });
    expect(treeMoveNames()).toContain("d4, move 1, Player 1");
  });

  it("leaves the board alone when its settings are cancelled or saved unchanged", async () => {
    const user = userEvent.setup();
    await openAnalysis("/analysis?moves=d4");

    await openBoardSettings(user);
    await user.click(screen.getByRole("radio", { name: "5×5" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await openBoardSettings(user);
    expect(screen.getByRole("radio", { name: "7×7" })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(window.location.search).toBe("?moves=d4");
    expect(screen.getAllByRole("gridcell")).toHaveLength(49);
  });

  it("keeps the engine on across a change of board size and handicap", async () => {
    const restoreWorker = installEngineWorkerProbe();
    const user = userEvent.setup();

    try {
      await openAnalysis("/analysis?moves=d4");
      await user.click(screen.getByRole("switch", { name: "Engine" }));
      await waitFor(() => {
        expect(EngineWorkerProbe.instances).toHaveLength(1);
      });

      await openBoardSettings(user);
      await user.click(screen.getByRole("radio", { name: "5×5" }));
      await user.click(screen.getByRole("button", { name: "Save" }));

      await waitFor(() => {
        expect(EngineWorkerProbe.instances).toHaveLength(2);
      });
      expect(screen.getByRole("switch", { name: "Engine" })).toBeChecked();
      expect(EngineWorkerProbe.instances[1]?.posted[0]?.request).toMatchObject({
        moves: [],
        boardSize: 5,
        handicapHalfPoints: 16,
      });

      await openBoardSettings(user);
      fireEvent.change(screen.getByRole("slider", { name: "Player 2's handicap" }), {
        target: { value: "20" },
      });
      await user.click(screen.getByRole("button", { name: "Save" }));

      // The 5×5 engine finishes the search it is on before it takes the next.
      const fiveByFive = EngineWorkerProbe.instances[1];
      act(() => {
        fiveByFive?.emit({
          type: "result",
          requestId: fiveByFive.posted[0]?.requestId ?? 0,
          response: engineSuccess("c3", 0, { exact: true }),
          elapsedMs: 1_000,
        });
      });
      await waitFor(() => {
        expect(fiveByFive?.posted).toHaveLength(2);
      });
      expect(screen.getByRole("switch", { name: "Engine" })).toBeChecked();
      expect(EngineWorkerProbe.instances[1]?.posted[1]?.request).toMatchObject({
        boardSize: 5,
        handicapHalfPoints: 20,
      });
    } finally {
      restoreWorker();
    }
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
      await user.click(screen.getByRole("button", { name: "Copy link" }));

      expect(writeText).toHaveBeenCalledWith(
        new URL("/analysis?moves=d4,a1", window.location.origin).href,
      );
      expect(screen.getByRole("status")).toHaveTextContent("Link copied");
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
    expect(screen.getByText("The board is full.")).toBeInTheDocument();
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
