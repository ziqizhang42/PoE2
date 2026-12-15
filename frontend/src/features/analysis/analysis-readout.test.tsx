import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createGame } from "@poe2/rules";

import { AnalysisReadout } from "./analysis-readout.tsx";
import type { EngineAnalysisReport } from "./engine-analysis.ts";
import { DEFAULT_ENGINE_SETTINGS } from "./analysis-settings.ts";
import { EngineSettingsContext } from "./engine-settings-context.ts";

const REPORT: EngineAnalysisReport = {
  bestMove: { row: 3, col: 3 },
  evaluationHalfPoints: -7,
  completedDepth: 6,
  nodes: 18_420,
  principalVariation: [
    { row: 3, col: 3 },
    { row: 2, col: 2 },
  ],
  lines: [
    {
      rank: 1,
      exact: false,
      move: { row: 3, col: 3 },
      equivalentMoves: [
        { row: 3, col: 3 },
        { row: 3, col: 4 },
      ],
      evaluationHalfPoints: -7,
      principalVariation: [
        { row: 3, col: 3 },
        { row: 2, col: 2 },
      ],
    },
    {
      rank: 2,
      exact: false,
      move: { row: 3, col: 2 },
      equivalentMoves: [{ row: 3, col: 2 }],
      evaluationHalfPoints: -3,
      principalVariation: [
        { row: 3, col: 2 },
        { row: 1, col: 1 },
      ],
    },
  ],
  exact: false,
  engineVersion: "0.2.0",
  apiVersion: 1,
};

const MCTS_REPORT: EngineAnalysisReport = {
  ...REPORT,
  winRate: 0.38,
  completedDepth: 3.29,
  selectiveDepth: 7,
  nodes: 946_176,
  lines: [
    { ...REPORT.lines[0], winRate: 0.38, visits: 850_000 },
    { ...REPORT.lines[1]!, winRate: 0.44, visits: 27_500 },
  ],
};

describe("analysis readout", () => {
  it("shows an MCTS search's expected results, simulations and depths instead of margins and nodes", () => {
    const readout = (report: EngineAnalysisReport) => (
      <AnalysisReadout state={{ status: "ready", report }} rootPlayer={2} viewer={2} />
    );
    const { rerender } = render(readout({ ...MCTS_REPORT, completedDepth: 22 }));
    // A whole depth keeps its decimal.
    expect(screen.getByText(/^depth/u)).toHaveTextContent("depth 22.0/, deepest 7");
    rerender(readout(MCTS_REPORT));

    const best = screen.getAllByText("62%");
    expect(best[0]).toHaveClass("text-pen-2-text");
    expect(screen.getByText("expected result for Player 2")).toBeInTheDocument();
    expect(screen.getByText("946,176")).toBeInTheDocument();
    expect(screen.getByText(/sims/u)).toBeInTheDocument();
    expect(screen.queryByText(/nodes/u)).not.toBeInTheDocument();
    // The simulations' average depth, to a decimal rounded down, then the deepest.
    expect(screen.getByText(/^depth/u)).toHaveTextContent("depth 3.2/, deepest 7");
    // Wins, draws and losses always show, with no draws at a half-point handicap.
    expect(screen.getByText("62% win · 0% draw · 38% loss")).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: /Line 1, expected result 62% for Player 2, 850K simulations,.+best line/u,
      }),
    ).toBeInTheDocument();
    // Player 2 to move gives up six points of their 62% chance.
    expect(
      screen.getByRole("button", {
        name: /Line 2, expected result 56% for Player 2, 27.5K simulations,.+estimated cost 6%/u,
      }),
    ).toBeInTheDocument();
  });

  it("splits the expected result into wins, draws and losses, a draw counting half", () => {
    const drawn: EngineAnalysisReport = {
      ...MCTS_REPORT,
      winRate: 0.62,
      drawRate: 0.08,
      lines: [{ ...MCTS_REPORT.lines[0], winRate: 0.62, drawRate: 0.08 }],
    };
    const { rerender } = render(
      <AnalysisReadout state={{ status: "ready", report: drawn }} rootPlayer={1} />,
    );

    // 58% and half of 8%, under the same two words as without draws.
    expect(screen.getAllByText("62%")[0]).toBeInTheDocument();
    expect(screen.getByText("expected result for Player 1")).toBeInTheDocument();
    expect(screen.getByText("58% win · 8% draw · 34% loss")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^Line 1, expected result 62% for Player 1, /u }),
    ).toBeInTheDocument();

    rerender(
      <AnalysisReadout state={{ status: "ready", report: drawn }} rootPlayer={1} viewer={2} />,
    );
    expect(screen.getByText("34% win · 8% draw · 58% loss")).toBeInTheDocument();
  });

  it("shows MCTS's net, which gives no margins, and warns under handicaps it did not learn", () => {
    const fromNet: EngineAnalysisReport = {
      ...MCTS_REPORT,
      evaluationHalfPoints: null,
      lines: [
        { ...MCTS_REPORT.lines[0], evaluationHalfPoints: null },
        { ...MCTS_REPORT.lines[1]!, evaluationHalfPoints: null },
      ],
    };
    const note = /^MCTS's net learned/u;
    const readout = (report: EngineAnalysisReport, handicapHalfPoints: number) => (
      <AnalysisReadout
        state={{ status: "ready", report }}
        rootGame={createGame({ boardSize: 7, handicapHalfPoints })}
      />
    );

    // The strongest net learned from 4 to 10 points, the standard 7 among them.
    const { rerender } = render(readout(fromNet, 14));
    expect(screen.getAllByText("38%")[0]).toBeInTheDocument();
    expect(screen.queryByText(note)).not.toBeInTheDocument();
    for (const outside of [6, 22]) {
      rerender(readout(fromNet, outside));
      expect(screen.getByText(note)).toHaveTextContent(
        "MCTS's net learned with handicaps from 4 to 10 points, so its expected results under this one are rough.",
      );
    }

    // The net before it learned at 5½ alone, so it says so under the standard 7 points.
    const withNet = (handicapHalfPoints: number) => (
      <EngineSettingsContext
        value={{
          settings: { ...DEFAULT_ENGINE_SETTINGS, search: "mcts", mctsNet: "mcts2/g000" },
          saveSettings: vi.fn(),
        }}
      >
        {readout(fromNet, handicapHalfPoints)}
      </EngineSettingsContext>
    );
    rerender(withNet(14));
    expect(screen.getByText(note)).toHaveTextContent(
      "MCTS's net learned with a 5.5-point handicap, so its expected results under this one are rough until late in the game.",
    );
    rerender(withNet(11));
    expect(screen.queryByText(note)).not.toBeInTheDocument();

    // Random playouts carry margins and learned nothing, so nothing is said.
    rerender(readout(MCTS_REPORT, 6));
    expect(screen.queryByText(note)).not.toBeInTheDocument();
  });

  it("gives Player 1's chance by default, whoever is to move", () => {
    render(<AnalysisReadout state={{ status: "ready", report: MCTS_REPORT }} rootPlayer={2} />);

    const best = screen.getAllByText("38%");
    // Player 2 still leads, so the number keeps their colour.
    expect(best[0]).toHaveClass("text-pen-2-text");
    expect(screen.getByText("expected result for Player 1")).toBeInTheDocument();
    // What a move costs is the same from either side.
    expect(
      screen.getByRole("button", {
        name: /Line 2, expected result 44% for Player 1, 27.5K simulations,.+estimated cost 6%/u,
      }),
    ).toBeInTheDocument();
  });

  it("turns a margin round for the side to move", () => {
    render(
      <AnalysisReadout state={{ status: "ready", report: REPORT }} rootPlayer={2} viewer={2} />,
    );

    const evaluations = screen.getAllByText("+3.5");
    expect(evaluations).toHaveLength(2);
    for (const evaluation of evaluations) {
      expect(evaluation).toHaveClass("text-pen-2-text");
    }
    expect(screen.getByText("for Player 2")).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: /Line 2, evaluation \+1.5 for Player 2, principal variation c4 b2, estimated cost 2/u,
      }),
    ).toBeInTheDocument();
  });

  it("says so when the engine cannot play this board", () => {
    render(<AnalysisReadout state={{ status: "unavailable" }} />);

    expect(screen.getByText(/cannot analyze this board/u)).toBeInTheDocument();
  });

  it("renders a completed engine report as a signed, color-coded value", () => {
    render(<AnalysisReadout state={{ status: "ready", report: REPORT }} rootPlayer={2} />);

    const evaluations = screen.getAllByText("−3.5");
    expect(evaluations).toHaveLength(2);
    for (const evaluation of evaluations) {
      expect(evaluation).toHaveClass("text-pen-2-text");
    }
    // The best move is the first line's first move, not a sentence of its own.
    expect(screen.queryByText(/Best move/u)).not.toBeInTheDocument();
    expect(screen.getByText("18,420")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Line 1/u }).parentElement).toHaveTextContent("d4c3");
    expect(screen.getByRole("button", { name: /Line 2/u }).parentElement).toHaveTextContent("c4b2");
    expect(screen.getByText(/Engine 0.2.0 · API 1/u)).toBeInTheDocument();
    expect(screen.queryByText("Candidate lines")).not.toBeInTheDocument();
    expect(screen.queryByText("Equivalent placements")).not.toBeInTheDocument();
  });

  it("previews the board a line reaches while one of its moves is hovered", async () => {
    render(<AnalysisReadout state={{ status: "ready", report: REPORT }} rootGame={createGame()} />);
    const move = screen.getByText("c3");

    await userEvent.hover(move);

    const preview = screen.getByTestId("line-preview");
    expect(preview).toHaveAttribute("aria-hidden", "true");
    expect(preview).toHaveTextContent("d4c3");
    expect(preview).toHaveTextContent(/Player [12] ahead by/u);

    await userEvent.unhover(move);

    expect(screen.queryByTestId("line-preview")).not.toBeInTheDocument();
  });

  it("plays a line through the clicked move when there is a board to play it on", async () => {
    const onPlayLine = vi.fn();
    const onSelectLine = vi.fn();
    render(
      <AnalysisReadout
        state={{ status: "ready", report: REPORT }}
        rootGame={createGame()}
        onSelectLine={onSelectLine}
        onPlayLine={onPlayLine}
      />,
    );

    await userEvent.click(
      screen.getByRole("button", { name: "Play line 1 through c3, move 2 of 2" }),
    );

    expect(onPlayLine).toHaveBeenCalledWith(REPORT.lines[0].principalVariation, 1);
    expect(onSelectLine).not.toHaveBeenCalled();
    expect(screen.queryByTestId("line-preview")).not.toBeInTheDocument();
  });

  it("gives each line one tab stop and moves along it with the arrow keys", async () => {
    render(
      <AnalysisReadout
        state={{ status: "ready", report: REPORT }}
        rootGame={createGame()}
        onPlayLine={vi.fn()}
      />,
    );
    const moves = within(screen.getByRole("group", { name: "Line 1 moves" })).getAllByRole(
      "button",
    );
    expect(moves.map((move) => move.tabIndex)).toEqual([0, -1]);

    moves[0]?.focus();
    await userEvent.keyboard("{ArrowRight}");

    expect(moves[1]).toHaveFocus();
    // Keyboard focus shows the same preview as hovering.
    expect(screen.getByTestId("line-preview")).toHaveTextContent("d4c3");
  });

  it("still selects a line from its moves where there is no board to play on", async () => {
    const onSelectLine = vi.fn();
    render(
      <AnalysisReadout
        state={{ status: "ready", report: REPORT }}
        rootGame={createGame()}
        onSelectLine={onSelectLine}
      />,
    );

    await userEvent.click(screen.getByText("b2"));

    expect(onSelectLine).toHaveBeenCalledWith(2);
    expect(screen.queryByRole("button", { name: /Play line/u })).not.toBeInTheDocument();
  });

  it("previews nothing without the analyzed position to play the line from", async () => {
    render(<AnalysisReadout state={{ status: "ready", report: REPORT }} />);

    await userEvent.hover(screen.getByText("c3"));

    expect(screen.queryByTestId("line-preview")).not.toBeInTheDocument();
  });

  it("keeps the last completed report visible while a replacement runs", () => {
    render(
      <AnalysisReadout
        state={{ status: "analyzing", progress: null, previous: REPORT, nodesPerSecond: null }}
        rootPlayer={2}
      />,
    );

    expect(screen.getByText("—").parentElement).toHaveTextContent("— nodes/s");
    expect(screen.getAllByText("−3.5")).toHaveLength(2);
  });

  it("shows live search throughput with a streamed depth", () => {
    render(
      <AnalysisReadout
        state={{
          status: "analyzing",
          progress: REPORT,
          previous: null,
          nodesPerSecond: 3_860_000,
        }}
        rootPlayer={2}
      />,
    );

    const rate = screen.getByText("3.9M").parentElement;
    expect(rate).toHaveTextContent("3.9M nodes/s");
    expect(rate).toHaveClass("rounded-full");
  });

  it("calls a position solved from the table exact, with no depth or nodes, and lines that cost", () => {
    const solved = {
      ...REPORT,
      exact: true,
      nodes: 0,
      lines: [
        { ...REPORT.lines[0], exact: true },
        ...REPORT.lines.slice(1).map((line) => ({ ...line, exact: true })),
      ],
    } as const;
    render(
      <AnalysisReadout
        state={{ status: "analyzing", progress: solved, previous: null, nodesPerSecond: 0 }}
        rootPlayer={2}
      />,
    );

    expect(screen.getByText("exact")).toBeInTheDocument();
    expect(screen.queryByText(/nodes/u)).not.toBeInTheDocument();
    expect(screen.queryByText(/depth/u)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Line 2, .*, costs 2$/u })).toBeInTheDocument();
  });

  it("keeps the nodes and rate of a search that solved the position, but not its depth", () => {
    const solved = { ...REPORT, exact: true, nodes: 2_400_000 } as const;
    render(
      <AnalysisReadout
        state={{ status: "ready", report: solved, nodesPerSecond: 1_200_000 }}
        rootPlayer={2}
      />,
    );

    expect(screen.getByText("exact")).toBeInTheDocument();
    expect(screen.getByText("2,400,000").parentElement).toHaveTextContent("2,400,000 nodes");
    expect(screen.getByText("1.2M").parentElement).toHaveTextContent("1.2M nodes/s");
    expect(screen.queryByText(/depth/u)).not.toBeInTheDocument();
  });

  it("shows no rate for a report that came from the cache", () => {
    render(<AnalysisReadout state={{ status: "ready", report: REPORT }} rootPlayer={2} />);

    expect(screen.getByText("18,420")).toBeInTheDocument();
    expect(screen.queryByText(/nodes\/s/u)).not.toBeInTheDocument();
  });

  it("selects a ranked line and computes cost in the root player's direction", async () => {
    const onSelectLine = vi.fn();
    const view = render(
      <AnalysisReadout
        state={{ status: "ready", report: REPORT }}
        rootPlayer={2}
        selectedRank={2}
        onSelectLine={onSelectLine}
      />,
    );

    expect(
      screen.getByRole("button", {
        name: /Line 2, evaluation −1.5 for Player 1, principal variation c4 b2, estimated cost 2/u,
      }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /Line 2/u })).toHaveClass(
      "border-pen-2",
      "bg-pen-2-soft",
    );
    expect(view.container.querySelector('[data-engine-rank="1"]')).toHaveAttribute(
      "data-root-player",
      "2",
    );
    expect(view.container.querySelector('[data-engine-rank="2"]')).toHaveAttribute(
      "data-selected",
      "true",
    );
    await userEvent.click(
      screen.getByRole("button", {
        name: /Line 1, evaluation −3.5 for Player 1, principal variation d4 c3, best line/u,
      }),
    );
    expect(onSelectLine).toHaveBeenCalledWith(1);
  });

  it("falls back to the candidate move when a line has no principal variation", () => {
    const report = {
      ...REPORT,
      lines: [
        REPORT.lines[0],
        { ...REPORT.lines[1], principalVariation: [] },
      ] as EngineAnalysisReport["lines"],
    };

    render(<AnalysisReadout state={{ status: "ready", report }} rootPlayer={2} />);

    expect(
      screen.getByRole("button", {
        name: /Line 2, evaluation −1.5 for Player 1, principal variation c4, estimated cost 2/u,
      }).parentElement,
    ).toHaveTextContent("c4");
  });

  it("distinguishes idle, loading, terminal positions, and failures", () => {
    const view = render(<AnalysisReadout state={{ status: "idle" }} />);
    expect(screen.getByText(/turn on the engine/iu)).toBeInTheDocument();

    view.rerender(<AnalysisReadout state={{ status: "loading" }} />);
    expect(screen.getByText("Loading engine…")).toBeInTheDocument();

    view.rerender(<AnalysisReadout state={{ status: "terminal" }} />);
    expect(screen.getByText("The board is full.")).toBeInTheDocument();

    view.rerender(
      <AnalysisReadout state={{ status: "error", message: "Search failed.", previous: null }} />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Search failed.");
  });
});
