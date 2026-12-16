import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { GameReplay } from "@poe2/protocol";
import { beforeEach, describe, expect, it } from "vitest";

import { allSquares, CELL_COUNT, formatSquare, PLAYER_ONE } from "@poe2/rules";

import { GamesRequestError } from "../../games/errors.ts";
import {
  createFakeAuthClient,
  createSilentQueryClient,
  createTestRuntime,
  GAME_ID,
  gameReplay,
  USER_ONE,
  USER_TWO,
  type TestRuntime,
} from "../../test/fakes.ts";
import { engineSuccess, EngineWorkerProbe, installEngineWorkerProbe } from "../../test/engine.ts";
import { renderApp } from "../../test/render.tsx";
import { chooseCandidateLines } from "../../test/candidate-lines.ts";
import { DEFAULT_ENGINE_SETTINGS } from "../analysis/analysis-settings.ts";

const FULL_GAME = allSquares().map(formatSquare);
const MIDGAME = ["d4", "a1", "e4", "a2", "f4"];

let runtime: TestRuntime;

beforeEach(() => {
  runtime = createTestRuntime({
    authClient: createFakeAuthClient({ fetchSession: async () => USER_ONE }),
    queryClient: createSilentQueryClient(),
  });
});

async function openReplay(gameId = GAME_ID): Promise<void> {
  renderApp(runtime, `/replay/${gameId}`);
  await waitFor(() => {
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
  });
}

function scrubber(): HTMLInputElement {
  return screen.getByRole("slider", { name: "Position after ply" }) as HTMLInputElement;
}

function timedReplay(): GameReplay & { clockHistory: NonNullable<GameReplay["clockHistory"]> } {
  const replay = gameReplay(MIDGAME);
  const balances = [
    { playerOne: 294_000, playerTwo: 300_000 },
    { playerOne: 294_000, playerTwo: 292_000 },
    { playerOne: 287_000, playerTwo: 292_000 },
    { playerOne: 287_000, playerTwo: 283_000 },
    { playerOne: 278_000, playerTwo: 283_000 },
  ];

  return {
    ...replay,
    timeControl: { kind: "timed", initialMs: 300_000, incrementMs: 3_000 },
    clockHistory: {
      moves: replay.moves.map((_move, index) => ({
        ply: index + 1,
        acceptedAt: new Date(Date.parse(replay.createdAt) + (index + 1) * 10_000).toISOString(),
        elapsedMs: 9_000,
        incrementAppliedMs: 3_000,
        remainingMs: balances[index] ?? { playerOne: 278_000, playerTwo: 283_000 },
      })),
      final: {
        remainingMs: { playerOne: 270_000, playerTwo: 275_000 },
        stoppedAt: replay.outcome.finishedAt,
      },
    },
  };
}

type EngineMove = NonNullable<Parameters<typeof engineSuccess>[0]>;

function treeMove(name: string): HTMLElement {
  return within(screen.getByRole("group", { name: "Explored moves" })).getByRole("button", {
    name,
  });
}

describe("replay screen", () => {
  it("names the screen without naming the game", async () => {
    runtime.gamesClient.fetchReplay.mockResolvedValue(gameReplay(FULL_GAME));

    await openReplay();

    expect(document.title).toBe("Replay — PoE2");
    expect(document.title).not.toContain(GAME_ID);
  });

  it("states who won and how before anything is touched", async () => {
    runtime.gamesClient.fetchReplay.mockResolvedValue(gameReplay(FULL_GAME));

    await openReplay();
    const heading = screen.getByRole("heading", { level: 1 });

    expect(heading).toHaveTextContent("beat");
    expect(heading).toHaveTextContent("by 33");
    expect(screen.getByText("Board full")).toBeInTheDocument();
  });

  it("says a conceded game was conceded rather than giving it a margin", async () => {
    runtime.gamesClient.fetchReplay.mockResolvedValue(
      gameReplay(MIDGAME, { resignedBy: PLAYER_ONE }),
    );

    await openReplay();

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("by resignation");
    expect(screen.getByText("Resigned")).toBeInTheDocument();
  });

  it("opens on the finished position rather than replaying it unasked", async () => {
    runtime.gamesClient.fetchReplay.mockResolvedValue(gameReplay(FULL_GAME));

    await openReplay();

    expect(scrubber().value).toBe(String(CELL_COUNT));
    expect(runtime.clock.pending()).toHaveLength(0);
  });

  it("allows continuous analysis to be armed on the finished position", async () => {
    runtime.gamesClient.fetchReplay.mockResolvedValue(gameReplay(FULL_GAME));

    await openReplay();
    const engine = screen.getByRole("switch", { name: "Engine" });

    expect(engine).toBeEnabled();
    await userEvent.click(engine);
    expect(engine).toBeChecked();
  });

  it("says whether the game counted", async () => {
    runtime.gamesClient.fetchReplay.mockResolvedValue(gameReplay(FULL_GAME, { rated: true }));

    await openReplay();

    expect(screen.getByText("Rated")).toBeInTheDocument();
  });

  it("is a real range input, which is where its keyboard support comes from", async () => {
    // jsdom does not implement native range-key behavior; assert the native control itself.
    runtime.gamesClient.fetchReplay.mockResolvedValue(gameReplay(MIDGAME));

    await openReplay();
    const range = scrubber();

    expect(range.type).toBe("range");
    expect(range.min).toBe("0");
    expect(range.max).toBe(String(MIDGAME.length));
    expect(range.step).toBe("1");
    expect(range).toHaveAccessibleName("Position after ply");
  });

  it("walks replay positions with page-level Left and Right Arrow shortcuts", async () => {
    runtime.gamesClient.fetchReplay.mockResolvedValue(gameReplay(MIDGAME));

    await openReplay();
    fireEvent.keyDown(document, { key: "ArrowLeft" });
    expect(scrubber()).toHaveValue(String(MIDGAME.length - 1));

    fireEvent.keyDown(document, { key: "ArrowRight" });
    expect(scrubber()).toHaveValue(String(MIDGAME.length));
  });

  it("takes focus, so the strip it drives shows the focus", async () => {
    runtime.gamesClient.fetchReplay.mockResolvedValue(gameReplay(MIDGAME));

    await openReplay();
    await userEvent.tab();

    for (let step = 0; step < 20 && document.activeElement !== scrubber(); step += 1) {
      await userEvent.tab();
    }

    expect(scrubber()).toHaveFocus();
  });

  it("announces the position and who was ahead there, not just a number", async () => {
    runtime.gamesClient.fetchReplay.mockResolvedValue(gameReplay(MIDGAME));

    await openReplay();

    expect(scrubber()).toHaveAttribute(
      "aria-valuetext",
      expect.stringContaining("Player") as never,
    );
    expect(scrubber().getAttribute("aria-valuetext")).toContain(`of ${String(MIDGAME.length)}`);
  });

  it("repriced every readout at the position it was scrubbed to", async () => {
    runtime.gamesClient.fetchReplay.mockResolvedValue(gameReplay(MIDGAME));

    await openReplay();
    fireEvent.change(scrubber(), { target: { value: "0" } });

    const readout = screen.getByRole("region", { name: "Score" });

    await waitFor(() => {
      expect(scrubber()).toHaveValue("0");
    });
    expect(readout).not.toHaveTextContent(/move 0 of 5|ahead/u);

    const playerOne = within(readout).getByRole("link", { name: USER_ONE.username }).closest("div");
    expect(playerOne).not.toBeNull();
    expect(within(playerOne as HTMLElement).getByText("0")).toBeInTheDocument();
    expect(within(playerOne as HTMLElement).getByText("no handicap")).toBeInTheDocument();

    expect(within(readout).getByText("0 + 7")).toBeInTheDocument();
    expect(within(readout).getAllByText("7")).toHaveLength(1);
  });

  it("selects initial, post-move, and final authoritative clock records by ply", async () => {
    runtime.gamesClient.fetchReplay.mockResolvedValue(timedReplay());

    await openReplay();
    const readout = screen.getByRole("region", { name: "Score" });

    expect(within(readout).getByText("4:30")).toBeInTheDocument();
    expect(within(readout).getByText("4:35")).toBeInTheDocument();

    fireEvent.change(scrubber(), { target: { value: "0" } });
    await waitFor(() => {
      expect(within(readout).getAllByText("5:00")).toHaveLength(2);
    });

    fireEvent.change(scrubber(), { target: { value: "1" } });
    await waitFor(() => {
      expect(within(readout).getByText("4:54")).toBeInTheDocument();
    });
    expect(within(readout).getByText("5:00")).toBeInTheDocument();
  });

  it("uses final clocks and a zero-move count when a timed game ends before ply one", async () => {
    const replay = gameReplay([]);
    runtime.gamesClient.fetchReplay.mockResolvedValue({
      ...replay,
      timeControl: { kind: "timed", initialMs: 300_000, incrementMs: 3_000 },
      outcome: { ...replay.outcome, reason: "timeout", winner: 2 },
      clockHistory: {
        moves: [],
        final: {
          remainingMs: { playerOne: 0, playerTwo: 240_000 },
          stoppedAt: replay.outcome.finishedAt,
        },
      },
    });

    await openReplay();

    const readout = within(screen.getByRole("region", { name: "Score" }));
    expect(readout.getByText("0:00")).toBeInTheDocument();
    expect(readout.getByText("4:00")).toBeInTheDocument();
    expect(readout.queryByText("5:00")).not.toBeInTheDocument();
    expect(screen.getByText("move 0 / 0")).toBeInTheDocument();
  });

  it("draws the clocks only as far as the position being read", async () => {
    runtime.gamesClient.fetchReplay.mockResolvedValue(timedReplay());

    await openReplay();
    await userEvent.click(screen.getByRole("radio", { name: "Time left" }));

    expect(
      screen.getByRole("img", {
        name: "Time left when the game ended: Player 1 4:30, Player 2 4:35.",
      }),
    ).toBeInTheDocument();

    fireEvent.change(scrubber(), { target: { value: "2" } });

    expect(
      screen.getByRole("img", { name: "Time left after move 2: Player 1 4:54, Player 2 4:52." }),
    ).toBeInTheDocument();
  });

  it("greys out time left for an untimed replay", async () => {
    runtime.gamesClient.fetchReplay.mockResolvedValue(gameReplay(MIDGAME));

    await openReplay();

    expect(screen.getByRole("radio", { name: "Time left" })).toBeDisabled();
  });

  it("prices every played move in the move list", async () => {
    runtime.gamesClient.fetchReplay.mockResolvedValue(timedReplay());

    await openReplay();
    const moves = screen.getByRole("region", { name: /Moves/u });

    expect(within(moves).getAllByText("9.0s")).toHaveLength(MIDGAME.length);

    fireEvent.change(scrubber(), { target: { value: "2" } });

    await waitFor(() => {
      expect(within(moves).getAllByText("9.0s")).toHaveLength(2);
    });
  });

  it("leaves the times out of a game that was never on a clock", async () => {
    runtime.gamesClient.fetchReplay.mockResolvedValue(gameReplay(MIDGAME));

    await openReplay();

    expect(
      within(screen.getByRole("region", { name: /Moves/u })).queryByText(/^\d+\.\d\s?s$/u),
    ).toBeNull();
    expect(
      within(screen.getByRole("region", { name: "Score" })).queryByText(/balances/u),
    ).toBeNull();
  });

  it("shows an authoritative timeout as a timeout rather than a board margin", async () => {
    const replay = timedReplay();
    runtime.gamesClient.fetchReplay.mockResolvedValue({
      ...replay,
      outcome: { ...replay.outcome, reason: "timeout", winner: 2 },
      clockHistory: {
        ...replay.clockHistory,
        final: {
          remainingMs: { playerOne: 0, playerTwo: 275_000 },
          stoppedAt: replay.outcome.finishedAt,
        },
      },
    });

    await openReplay();

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("on time");
    expect(screen.getByText("Timeout")).toBeInTheDocument();
  });

  it("shows only the moves up to the position being read", async () => {
    runtime.gamesClient.fetchReplay.mockResolvedValue(gameReplay(MIDGAME));

    await openReplay();
    const moves = screen.getByRole("region", { name: /Moves/u });
    expect(within(moves).getByText("f4")).toBeInTheDocument();

    fireEvent.change(scrubber(), { target: { value: "0" } });

    await waitFor(() => {
      expect(within(moves).queryByText("f4")).not.toBeInTheDocument();
    });
  });

  it("keeps position and whole-game analysis inside replay", async () => {
    runtime.gamesClient.fetchReplay.mockResolvedValue(gameReplay(MIDGAME));

    await openReplay();
    const engineCard = screen.getByRole("region", { name: "Engine" });
    expect(within(engineCard).getByRole("switch", { name: "Engine" })).toBeEnabled();
    expect(within(engineCard).getByRole("button", { name: "Analyze game" })).toBeEnabled();
    expect(engineCard).not.toHaveTextContent(/not connected/u);
    expect(screen.queryByRole("heading", { name: "Position analysis" })).not.toBeInTheDocument();
    const timeline = screen.getByRole("group", { name: "Evaluation timeline" });
    expect(within(timeline).queryAllByRole("button")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Board score" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Engine evaluation" })).not.toBeInTheDocument();
    expect(within(timeline).queryByRole("switch", { name: "Engine" })).not.toBeInTheDocument();
    expect(
      within(timeline).queryByRole("button", { name: "Analyze game" }),
    ).not.toBeInTheDocument();
  });

  it("keeps the complete board-score history visible while scrubbing backward", async () => {
    runtime.gamesClient.fetchReplay.mockResolvedValue(gameReplay(MIDGAME));

    await openReplay();
    const timeline = screen.getByRole("group", { name: "Evaluation timeline" });
    const scoreGraph = within(timeline).getByRole("img");
    const linePoints = () =>
      scoreGraph.querySelector("polyline")?.getAttribute("points")?.split(" ") ?? [];
    expect(linePoints()).toHaveLength(MIDGAME.length + 1);

    fireEvent.change(scrubber(), { target: { value: "0" } });

    await waitFor(() => {
      expect(scrubber()).toHaveValue("0");
    });
    expect(linePoints()).toHaveLength(MIDGAME.length + 1);
  });

  it("shows engine evaluation and candidate lines automatically once analysis is available", async () => {
    runtime.gamesClient.fetchReplay.mockResolvedValue(gameReplay(MIDGAME));
    const restoreWorker = installEngineWorkerProbe();

    try {
      await openReplay();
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
          update: engineSuccess("g7", -3),
          elapsedMs: 250,
        });
      });

      expect(
        await within(timeline).findByRole("img", { name: /Engine evaluation after each move/u }),
      ).toHaveAccessibleName(/1 of 6 positions analyzed/u);
      expect(scrubber()).toHaveAttribute(
        "aria-valuetext",
        expect.stringContaining("engine evaluation −1.5") as never,
      );
      expect(
        screen.getByRole("gridcell", { name: /^g7, empty, .*engine candidate rank 1, selected/u }),
      ).toBeVisible();
      expect(screen.queryByRole("button", { name: "Engine evaluation" })).not.toBeInTheDocument();

      expect(screen.getByRole("heading", { name: "Engine" })).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Engine settings" }));
      const dialog = screen.getByRole("dialog", { name: "Engine settings" });
      const candidates = within(dialog).getByRole("button", { name: "Candidate lines 1 line" });
      await userEvent.click(candidates);
      expect(within(dialog).getByRole("slider", { name: "Lines" })).toHaveAttribute("max", "4");
      expect(within(dialog).getByRole("slider", { name: "Live analysis" })).toHaveValue("0");
      expect(within(dialog).getByRole("slider", { name: "Game analysis" })).toHaveValue("0");
    } finally {
      restoreWorker();
    }
  });

  it("lists MCTS's moves on the game by count and share of its simulations, as off it", async () => {
    window.localStorage.setItem(
      "poe2-engine-settings",
      JSON.stringify({ ...DEFAULT_ENGINE_SETTINGS, search: "mcts", mctsLineShare: "3%" }),
    );
    runtime.gamesClient.fetchReplay.mockResolvedValue(gameReplay(MIDGAME));
    const restoreWorker = installEngineWorkerProbe();

    try {
      await openReplay();
      await userEvent.click(screen.getByRole("switch", { name: "Engine" }));
      await waitFor(() => {
        expect(EngineWorkerProbe.instances).toHaveLength(1);
      });
      const worker = EngineWorkerProbe.instances[0];
      const command = worker?.posted[0];
      if (worker === undefined || command?.type !== "analyze") {
        throw new Error("The engine Worker did not receive an analysis request.");
      }
      // The position on the game asks for every move, as one off it does.
      expect(command.request.multiPv).toBe(49);

      const success = engineSuccess("e5", 9, { nodes: 100_000 });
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
              { ...line("e5", 80_000), rank: 1 },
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

      // Another share shows more of the same search, up to the count.
      await userEvent.click(screen.getByRole("button", { name: "Engine settings" }));
      await chooseCandidateLines({ share: "any" });
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      expect(await screen.findByRole("button", { name: /^Line 5, / })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /^Line 6, / })).not.toBeInTheDocument();
      expect(markedRanks()).toEqual(new Set([1, 2, 3, 4, 5]));

      // And back down again.
      await userEvent.click(screen.getByRole("button", { name: "Engine settings" }));
      await chooseCandidateLines({ count: 2 });
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => {
        expect(screen.queryByRole("button", { name: /^Line 3, / })).not.toBeInTheDocument();
      });
      expect(markedRanks()).toEqual(new Set([1, 2]));
    } finally {
      restoreWorker();
    }
  });

  it("uses the saved per-move budget for whole-game replay analysis", async () => {
    runtime.gamesClient.fetchReplay.mockResolvedValue(gameReplay(MIDGAME));
    const restoreWorker = installEngineWorkerProbe();

    try {
      await openReplay();
      await userEvent.click(screen.getByRole("button", { name: "Engine settings" }));
      fireEvent.change(screen.getByRole("slider", { name: "Game analysis" }), {
        target: { value: "4" },
      });
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      await userEvent.click(screen.getByRole("button", { name: "Analyze game" }));

      await waitFor(() => {
        expect(EngineWorkerProbe.instances).toHaveLength(1);
      });
      expect(EngineWorkerProbe.instances[0]?.posted[0]?.request).toMatchObject({
        moves: [],
        searchTimeMs: 20_000,
        multiPv: 1,
      });
    } finally {
      restoreWorker();
    }
  });

  it("keeps continuous analysis running as the selected replay position changes", async () => {
    runtime.gamesClient.fetchReplay.mockResolvedValue(gameReplay(MIDGAME));
    const restoreWorker = installEngineWorkerProbe();

    try {
      await openReplay();
      await userEvent.click(screen.getByRole("switch", { name: "Engine" }));

      await waitFor(() => {
        expect(EngineWorkerProbe.instances).toHaveLength(1);
      });
      expect(EngineWorkerProbe.instances[0]?.posted[0]?.request.moves).toEqual(MIDGAME);

      fireEvent.change(scrubber(), { target: { value: "2" } });
      await waitFor(() => {
        expect(EngineWorkerProbe.instances).toHaveLength(2);
      });
      expect(EngineWorkerProbe.instances[0]?.terminated).toBe(true);
      expect(EngineWorkerProbe.instances[1]?.posted[0]?.request.moves).toEqual(MIDGAME.slice(0, 2));

      await userEvent.click(screen.getByRole("switch", { name: "Engine" }));
      expect(EngineWorkerProbe.instances[1]?.terminated).toBe(true);
    } finally {
      restoreWorker();
    }
  });

  it("describes the board for a reader who cannot see it, square by square", async () => {
    runtime.gamesClient.fetchReplay.mockResolvedValue(gameReplay(MIDGAME));

    await openReplay();

    expect(
      screen.getByRole("grid", { name: /7 by 7\. 5 of 49 squares played\. Player 2 to move/u }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("gridcell")).toHaveLength(CELL_COUNT);
    expect(screen.getByRole("gridcell", { name: "f4, Player 1, last move" })).toBeInTheDocument();
  });

  it("explores a line off the game without changing the game", async () => {
    const user = userEvent.setup();
    runtime.gamesClient.fetchReplay.mockResolvedValue(gameReplay(MIDGAME));

    await openReplay();
    fireEvent.keyDown(document, { key: "ArrowLeft" });
    fireEvent.keyDown(document, { key: "ArrowLeft" });
    await user.click(screen.getByRole("gridcell", { name: /^g7, empty/u }));

    expect(screen.getByRole("status")).toHaveTextContent("Exploring from move 4.");
    expect(scrubber()).toHaveValue("4");
    expect(scrubber()).toHaveAttribute("max", "4");
    // The game record stops where the line leaves it; the tree holds both.
    const record = screen.getByRole("region", { name: /Moves/u });
    expect(within(record).getByText("e4")).toBeInTheDocument();
    expect(within(record).queryByText("a2")).not.toBeInTheDocument();
    expect(treeMove("a2, move 4, Player 2")).toBeInTheDocument();
    expect(treeMove("g7, move 4, Player 2")).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("button", { name: "Delete from here" })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "Back to the game" }));

    expect(scrubber()).toHaveValue("3");
    expect(scrubber()).toHaveAttribute("max", String(MIDGAME.length));
    expect(screen.queryByText(/Exploring from/u)).not.toBeInTheDocument();
    // Game moves cannot be deleted or demoted.
    await user.click(treeMove("a2, move 4, Player 2"));
    expect(screen.getByRole("button", { name: "Delete from here" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Make main line" })).toBeDisabled();
  });

  it("keeps the lines explored in a game for the next visit, and can clear them", async () => {
    const user = userEvent.setup();
    runtime.gamesClient.fetchReplay.mockResolvedValue(gameReplay(MIDGAME));
    const view = renderApp(runtime, `/replay/${GAME_ID}`);
    await screen.findByRole("heading", { level: 1 });
    fireEvent.keyDown(document, { key: "ArrowLeft" });
    await user.click(screen.getByRole("gridcell", { name: /^g7, empty/u }));
    view.unmount();

    await openReplay();

    // The replay still opens on the finished game.
    expect(scrubber()).toHaveValue(String(MIDGAME.length));
    expect(treeMove("g7, move 5, Player 1")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear" }));
    await user.click(
      within(screen.getByRole("group", { name: "Clear the move tree" })).getByRole("button", {
        name: "Clear",
      }),
    );

    expect(screen.queryByRole("button", { name: /^g7, move 5/u })).not.toBeInTheDocument();
    expect(treeMove("f4, move 5, Player 1")).toBeInTheDocument();
  });

  it("plays a clicked engine line into a branch and searches where it ends", async () => {
    runtime.gamesClient.fetchReplay.mockResolvedValue(gameReplay(MIDGAME));
    const restoreWorker = installEngineWorkerProbe();

    try {
      await openReplay();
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
          update: {
            ...engineSuccess("g7", -3),
            principalVariation: ["g7", "b2"],
            lines: [
              {
                rank: 1,
                move: "g7",
                equivalentMoves: ["g7"],
                evaluationHalfPoints: -3,
                principalVariation: ["g7", "b2"],
                exact: false,
              },
            ],
          },
          elapsedMs: 250,
        });
      });

      await userEvent.click(
        await screen.findByRole("button", { name: "Play line 1 through b2, move 2 of 2" }),
      );
      act(() => {
        runtime.clock.fire();
      });

      expect(treeMove("b2, move 7, Player 1")).toHaveAttribute("aria-current", "true");
      expect(screen.getByRole("status")).toHaveTextContent("from move 6.");
      await waitFor(() => {
        expect(EngineWorkerProbe.instances).toHaveLength(2);
      });
      expect(EngineWorkerProbe.instances[0]?.terminated).toBe(true);
      expect(EngineWorkerProbe.instances[1]?.posted[0]?.request.moves).toEqual([
        ...MIDGAME,
        "g7",
        "b2",
      ]);
    } finally {
      restoreWorker();
    }
  });

  it("replays a drawn 5×5 game on its own board, and analyzes it on the 5×5 engine", async () => {
    runtime.gamesClient.fetchReplay.mockResolvedValue(
      gameReplay(allSquares(5).map(formatSquare), {
        variant: { boardSize: 5, handicapHalfPoints: 16 },
      }),
    );
    const restoreWorker = installEngineWorkerProbe();

    try {
      await openReplay();

      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
        `${USER_ONE.username} drew with ${USER_TWO.username}`,
      );
      expect(screen.getByText("5×5, 8-point handicap")).toBeInTheDocument();
      expect(screen.getAllByRole("gridcell")).toHaveLength(25);
      expect(scrubber()).toHaveAttribute("max", "25");
      expect(screen.getByText("40 + 8")).toBeInTheDocument();
      expect(screen.queryByText(/it is off/u)).not.toBeInTheDocument();

      await userEvent.click(screen.getByRole("button", { name: "Analyze game" }));
      await waitFor(() => {
        expect(EngineWorkerProbe.instances).toHaveLength(1);
      });
      expect(EngineWorkerProbe.instances[0]?.posted[0]?.request).toMatchObject({
        moves: [],
        boardSize: 5,
        handicapHalfPoints: 16,
      });
    } finally {
      restoreWorker();
    }
  });

  it("replays a 3×3 game played perfectly as a draw, and solves it on the 3×3 engine", async () => {
    runtime.gamesClient.fetchReplay.mockResolvedValue(
      gameReplay(["b2", "b1", "a2", "c2", "b3", "a3", "a1", "c1", "c3"], {
        variant: { boardSize: 3, handicapHalfPoints: 14 },
      }),
    );
    const restoreWorker = installEngineWorkerProbe();

    try {
      await openReplay();

      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
        `${USER_ONE.username} drew with ${USER_TWO.username}`,
      );
      expect(screen.getByText("3×3, 7-point handicap")).toBeInTheDocument();
      expect(screen.getAllByRole("gridcell")).toHaveLength(9);
      expect(scrubber()).toHaveAttribute("max", "9");
      expect(screen.getByText("7 + 7")).toBeInTheDocument();
      expect(screen.queryByText(/it is off/u)).not.toBeInTheDocument();

      await userEvent.click(screen.getByRole("button", { name: "Analyze game" }));
      await waitFor(() => {
        expect(EngineWorkerProbe.instances).toHaveLength(1);
      });
      expect(EngineWorkerProbe.instances[0]?.posted[0]?.request).toMatchObject({
        moves: [],
        boardSize: 3,
        handicapHalfPoints: 14,
      });
    } finally {
      restoreWorker();
    }
  });

  it("says a game in play is simply not there, without hinting that it exists", async () => {
    runtime.gamesClient.fetchReplay.mockRejectedValue(
      new GamesRequestError({
        kind: "http",
        message: "No such game",
        status: 404,
        code: "game_not_found",
      }),
    );

    await openReplay();

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Game not found");
    expect(screen.getByText("Only finished games can be replayed.")).toBeInTheDocument();
  });

  it("reports a transport failure as itself rather than as a missing game", async () => {
    runtime.gamesClient.fetchReplay.mockRejectedValue(
      new GamesRequestError({
        kind: "network",
        message: "Could not reach the server.",
        status: null,
        code: null,
      }),
    );

    await openReplay();

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Couldn't load the game");
  });

  it("names both players, because both are entitled to read it", async () => {
    runtime.gamesClient.fetchReplay.mockResolvedValue(gameReplay(FULL_GAME));

    await openReplay();
    const mainElement = screen.getByRole("main");
    const main = mainElement.textContent ?? "";
    const replay = within(mainElement);

    expect(main).toContain(USER_ONE.username);
    expect(main).toContain(USER_TWO.username);
    for (const user of [USER_ONE, USER_TWO]) {
      const links = replay.getAllByRole("link", { name: user.username });
      expect(links.length).toBeGreaterThanOrEqual(2);
      for (const link of links) {
        expect(link).toHaveAttribute("href", `/player/${user.username}`);
      }
    }
  });

  it("offers nothing the server cannot do", async () => {
    runtime.gamesClient.fetchReplay.mockResolvedValue(gameReplay(FULL_GAME));
    await openReplay();

    const main = screen.getByRole("main").textContent ?? "";
    for (const pattern of [
      /\bbot\b/iu,
      /\brematch\b/iu,
      /\bplay again\b/iu,
      /\bstake/iu,
      /\bglicko/iu,
      /\bshare\b/iu,
    ]) {
      expect(main).not.toMatch(pattern);
    }
  });
});
