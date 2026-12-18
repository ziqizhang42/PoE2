import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { UNTIMED } from "@poe2/protocol";
import { parseSquare, STANDARD_VARIANT } from "@poe2/rules";

import {
  createFakeAuthClient,
  createTestRuntime,
  FAKE_WALL_EPOCH_MS,
  type TestRuntime,
} from "../../test/fakes.ts";
import { engineSuccess, EngineWorkerProbe, installEngineWorkerProbe } from "../../test/engine.ts";
import { renderApp } from "../../test/render.tsx";
import { chooseOption, optionNames } from "../../test/select.ts";
import { DEFAULT_MCTS_NET, DEFAULT_NET, NO_NET } from "../analysis/engine-nets.ts";
import { playBotGameMove, resignBotGame, startBotGame, type BotGame } from "./bot-game.ts";
import { BOT_SETUP_STORAGE_KEY, botGameStore } from "./bot-game-storage.ts";
import { DEFAULT_BOT_OPPONENT, NODE_STOPS } from "./bot-opponent.ts";
import { MIN_BOT_REPLY_MS } from "./use-bot-game.ts";

let restoreWorker: () => void;

beforeEach(() => {
  restoreWorker = installEngineWorkerProbe();
});

afterEach(() => {
  restoreWorker();
});

function runtime(): TestRuntime {
  return createTestRuntime({
    authClient: createFakeAuthClient({ fetchSession: async () => null }),
  });
}

function square(name: string): HTMLElement {
  return screen.getByRole("gridcell", { name: new RegExp(`^${name},`, "u") });
}

async function openSetup(app: TestRuntime): Promise<void> {
  renderApp(app, "/bot");
  await screen.findByRole("heading", { name: "Play the bot", level: 1 });
}

async function startGame(): Promise<void> {
  await userEvent.click(screen.getByRole("button", { name: "Start game" }));
  await screen.findByRole("heading", { name: "You vs the bot", level: 1 });
}

/** The bot's latest search, once it has asked for one. */
async function botSearch(count = 1) {
  await waitFor(() => {
    expect(EngineWorkerProbe.instances.flatMap((worker) => worker.posted)).toHaveLength(count);
  });
  const worker = EngineWorkerProbe.instances.at(-1);
  const command = worker?.posted.at(-1);
  if (worker === undefined || command === undefined) {
    throw new Error("The bot did not ask the engine for a move.");
  }
  return { worker, command };
}

/** The engine answers, and the bot's move lands once its short pause is over. */
async function botReplies(app: TestRuntime, move: Parameters<typeof engineSuccess>[0], count = 1) {
  const { worker, command } = await botSearch(count);
  act(() => {
    worker.emit({
      type: "result",
      requestId: command.requestId,
      response: engineSuccess(move),
      elapsedMs: 1_000,
    });
  });
  act(() => {
    app.clock.advance(MIN_BOT_REPLY_MS);
    app.clock.fire();
  });
}

function savedGame(overrides: Partial<BotGame> = {}): BotGame {
  return {
    ...startBotGame({
      id: "11111111-1111-4111-8111-111111111111",
      now: FAKE_WALL_EPOCH_MS,
      variant: STANDARD_VARIANT,
      humanSeat: 1,
      opponent: DEFAULT_BOT_OPPONENT,
      timeControl: UNTIMED,
    }),
    ...overrides,
  };
}

function withMove(game: BotGame, text: string): BotGame {
  const parsed = parseSquare(text, game.variant.boardSize);
  const next = parsed === null ? null : playBotGameMove(game, parsed, FAKE_WALL_EPOCH_MS);
  if (next === null) {
    throw new Error(`${text} was refused`);
  }
  return next;
}

describe("playing the bot", () => {
  it("needs no account, and is linked from the top of every page", async () => {
    const app = runtime();
    renderApp(app, "/");

    await userEvent.click(
      within(screen.getByRole("navigation", { name: "Main" })).getByRole("link", { name: "Bot" }),
    );

    expect(await screen.findByRole("heading", { name: "Play the bot", level: 1 })).toBeVisible();
  });

  it("starts a game with the choices made, and remembers them for next time", async () => {
    const app = runtime();
    await openSetup(app);

    await userEvent.click(screen.getByRole("radio", { name: "MCTS" }));
    await startGame();

    expect(screen.getByText("You are Player 1")).toBeVisible();
    // MCTS starts as strong as minimax was: a simulation with its net is worth ten positions.
    expect(screen.getByText("MCTS, 1,000 simulations per move")).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("Your turn");
    expect(JSON.parse(window.localStorage.getItem(BOT_SETUP_STORAGE_KEY) ?? "{}")).toMatchObject({
      seat: 1,
      opponent: {
        search: "mcts",
        net: DEFAULT_MCTS_NET,
        limit: { kind: "nodes", nodes: 1_000 },
      },
    });
  });

  it("says what each search does, and offers minimax's nets in a drop-down", async () => {
    await openSetup(runtime());

    expect(screen.getByText(/^Looks ahead through every reply/u)).toBeVisible();
    const nets = screen.getByRole("combobox", { name: "Net" });
    expect(nets).toHaveTextContent(DEFAULT_NET);
    expect(optionNames(nets)).toEqual([
      "run2/g000",
      "run1/g002",
      "run1/g001",
      "run1/g000",
      "No net",
    ]);
    // How strong each net is goes unsaid here.
    expect(screen.queryByText(/^Scored/u)).not.toBeInTheDocument();

    // The bot plays with the net chosen.
    await chooseOption(nets, "run1/g001");
    expect(nets).toHaveTextContent("run1/g001");
    // A weaker net makes the same limit less menacing.
    expect(screen.getByText("Sharp")).toBeVisible();
    await startGame();
    expect(screen.getByText("Minimax with run1/g001, 10,000 positions per move")).toBeVisible();
  });

  it("plays minimax with no net, the weakest choice, when it is chosen", async () => {
    const app = runtime();
    await openSetup(app);

    await chooseOption(screen.getByRole("combobox", { name: "Net" }), "No net");
    expect(screen.getByRole("combobox", { name: "Net" })).toHaveTextContent("No net");
    expect(screen.getByText("Steady")).toBeVisible();
    await startGame();
    expect(screen.getByText("Minimax with no net, 10,000 positions per move")).toBeVisible();

    await userEvent.click(square("d4"));
    const { command } = await botSearch();
    expect(command.engine).toMatchObject({ net: NO_NET });
  });

  it("offers MCTS nets of its own, and plays it without one when chosen", async () => {
    const app = runtime();
    await openSetup(app);

    await chooseOption(screen.getByRole("combobox", { name: "Net" }), "run1/g001");
    await userEvent.click(screen.getByRole("radio", { name: "MCTS" }));
    expect(screen.getByText(/^Looks deepest at the likeliest moves/u)).toBeVisible();
    // MCTS starts on its strongest net, whatever minimax had.
    const nets = screen.getByRole("combobox", { name: "Net" });
    expect(nets).toHaveTextContent(DEFAULT_MCTS_NET);
    expect(optionNames(nets)).toEqual([
      DEFAULT_MCTS_NET,
      "mcts5/g002",
      "mcts5/g001",
      "mcts5/g000",
      "mcts4/g000",
      "mcts2/g000",
      "No net",
    ]);

    // Without its net MCTS plays random games out, far weaker for the same simulations.
    await chooseOption(nets, "No net");
    expect(screen.getByText("Steady")).toBeVisible();
    await startGame();
    expect(screen.getByText("MCTS with no net, 1,000 simulations per move")).toBeVisible();

    await userEvent.click(square("d4"));
    const { command } = await botSearch();
    expect(command.engine).toMatchObject({ search: "mcts", net: NO_NET });
  });

  it("says how hard the bot is to beat, more so as the limit climbs", async () => {
    await openSetup(runtime());
    const limit = screen.getByRole("slider", { name: "Positions per move" });

    expect(screen.getByText("Ruthless")).toBeVisible();
    expect(screen.getByText("Winning takes your very best.")).toBeVisible();
    expect(limit).toHaveAttribute(
      "aria-valuetext",
      "10,000 positions. Ruthless: Winning takes your very best.",
    );
    expect(limit).not.toHaveClass("slider-halo");

    // Minimax is never gentle.
    fireEvent.change(limit, { target: { value: "0" } });
    expect(screen.getByText("Steady")).toBeVisible();

    fireEvent.change(limit, { target: { value: String(NODE_STOPS.minimax.length - 1) } });
    expect(screen.getByText("Merciless")).toBeVisible();
    expect(screen.getByText("You will very likely lose.")).toBeVisible();
    expect(limit).toHaveClass("slider-halo");

    // MCTS keeps the strength: a million simulations with its net.
    await userEvent.click(screen.getByRole("radio", { name: "MCTS" }));
    const simulations = screen.getByRole("slider", { name: "Simulations per move" });
    expect(simulations).toHaveAttribute(
      "aria-valuetext",
      expect.stringMatching(/^1,000,000 simulations\. Merciless/u),
    );
    // With its net it is never gentle either.
    fireEvent.change(simulations, { target: { value: "0" } });
    expect(simulations).toHaveAttribute(
      "aria-valuetext",
      expect.stringMatching(/^10 simulations\. Steady/u),
    );
    // Without it, it is gentle below a thousand.
    await chooseOption(screen.getByRole("combobox", { name: "Net" }), "No net");
    fireEvent.change(simulations, { target: { value: "3" } });
    expect(simulations).toHaveAttribute(
      "aria-valuetext",
      expect.stringMatching(/^300 simulations\. Gentle/u),
    );
  });

  it("writes the handicap's half again when the settings change how, though the page reads no settings", async () => {
    await openSetup(runtime());
    const handicap = screen.getByRole("slider", { name: "Player 2's handicap" });
    expect(screen.getByText("7 points")).toBeVisible();
    // The usual 7 points has no half to write, so take half a point off.
    fireEvent.change(handicap, { target: { value: "13" } });
    expect(screen.getByText("6.5 points")).toBeVisible();

    await userEvent.click(screen.getByRole("button", { name: "Settings" }));
    await userEvent.click(screen.getByRole("radio", { name: "5½" }));
    await userEvent.click(screen.getByRole("button", { name: "Done" }));

    expect(screen.getByText("6½ points")).toBeVisible();
    expect(handicap).toHaveAttribute("aria-valuetext", "6½ points");
    // The same slider, so the page was written again rather than built anew.
    expect(screen.getByRole("slider", { name: "Player 2's handicap" })).toBe(handicap);
  });

  it("answers your move with the engine's, searched to the node limit alone", async () => {
    const app = runtime();
    await openSetup(app);
    await startGame();

    await userEvent.click(square("d4"));
    const { command } = await botSearch();
    // A new engine's stop signal holds 0, so its first search runs while it does.
    expect(command.request).toEqual({
      moves: ["d4"],
      maxNodes: 10_000,
      handicapHalfPoints: 14,
      stopId: 0,
    });
    // One thread and the default table; minimax, the engine's default, may go unnamed.
    expect(command.engine).toMatchObject({ threads: 1, hashMb: 64 });
    expect(command.engine.search ?? "minimax").toBe("minimax");
    expect(command.engine.net ?? DEFAULT_NET).toBe(DEFAULT_NET);
    expect(screen.getByRole("status")).toHaveTextContent("The bot is thinking");
    expect(square("a1")).toHaveAttribute("aria-disabled", "true");

    await botReplies(app, "a1");

    expect(screen.getByRole("status")).toHaveTextContent("The bot played a1");
    expect(square("a1")).toHaveAccessibleName(/^a1, player 2, theirs/u);
    expect(botGameStore.games()[0]?.moves).toHaveLength(2);

    // The next move is searched by the same engine, which keeps what it searched.
    await userEvent.click(square("d5"));
    const next = await botSearch(2);
    expect(next.command.request.moves).toEqual(["d4", "a1", "d5"]);
    expect(EngineWorkerProbe.instances).toHaveLength(1);
    expect(next.worker.terminated).toBe(false);
  });

  it("moves first when you take the second seat", async () => {
    const app = runtime();
    await openSetup(app);

    await userEvent.click(screen.getByRole("radio", { name: "Player 2" }));
    await startGame();

    const { command } = await botSearch();
    expect(command.request.moves).toEqual([]);
    await botReplies(app, "d4");
    expect(screen.getByRole("status")).toHaveTextContent("Your turn");
  });

  it("explains that the bot plays perfectly on a solved board, in place of its strength", async () => {
    const app = runtime();
    await openSetup(app);

    await userEvent.click(screen.getByRole("radio", { name: "5×5" }));

    expect(screen.getByText(/The bot plays 5×5 perfectly/u)).toBeVisible();
    expect(screen.queryByRole("radio", { name: "MCTS" })).not.toBeInTheDocument();
  });

  it("loses on time when your clock runs out on your turn", async () => {
    const app = runtime();
    await openSetup(app);
    await userEvent.click(screen.getByRole("checkbox", { name: "No clock" }));
    await userEvent.click(screen.getByRole("button", { name: "1 + 0" }));
    await startGame();

    act(() => {
      app.clock.advance(60_000);
      app.clock.fire();
    });

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "You lost" })).toBeVisible();
    expect(dialog).toHaveTextContent("on time");
    expect(botGameStore.games()[0]?.outcome?.reason).toBe("timeout");
  });

  it("lets you resign, then review the game with the engine", async () => {
    const app = runtime();
    await openSetup(app);
    await startGame();

    await userEvent.click(screen.getByRole("button", { name: "Resign" }));
    await userEvent.click(screen.getByRole("button", { name: "Yes, resign" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("link", { name: "Review" }));

    expect(
      await screen.findByRole("heading", { name: "The bot beat you by resignation", level: 1 }),
    ).toBeVisible();
    expect(screen.getByRole("switch", { name: "Engine" })).toBeVisible();
  });

  it("says why the bot could not move, and tries again when asked", async () => {
    const app = runtime();
    await openSetup(app);
    await startGame();
    await userEvent.click(square("d4"));
    const { worker, command } = await botSearch();

    act(() => {
      worker.emit({
        type: "failure",
        requestId: command.requestId,
        message: "The analysis Worker crashed.",
      });
    });

    expect(await screen.findByRole("alert")).toHaveTextContent("The analysis Worker crashed.");
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    await botReplies(app, "a1", 2);
    expect(screen.getByRole("status")).toHaveTextContent("The bot played a1");
  });

  it("opens a game already decided in the replay", async () => {
    botGameStore.save(resignBotGame(withMove(savedGame(), "d4"), FAKE_WALL_EPOCH_MS));

    renderApp(runtime(), "/bot/11111111-1111-4111-8111-111111111111");

    expect(
      await screen.findByRole("heading", { name: "The bot beat you by resignation", level: 1 }),
    ).toBeVisible();
  });

  it("says so when the game is not kept in this browser", async () => {
    renderApp(runtime(), "/bot/22222222-2222-4222-8222-222222222222");

    expect(await screen.findByRole("heading", { name: "Game not found" })).toBeVisible();
  });

  it("lists the games kept, to resume or review, and forgets one when asked", async () => {
    botGameStore.save(savedGame());
    botGameStore.save(
      resignBotGame(
        savedGame({
          id: "33333333-3333-4333-8333-333333333333",
          createdAt: FAKE_WALL_EPOCH_MS + 1,
        }),
        FAKE_WALL_EPOCH_MS + 2,
      ),
    );
    const app = runtime();
    await openSetup(app);

    const list = within(screen.getByRole("list"));
    expect(list.getByRole("link", { name: "Resume" })).toHaveAttribute(
      "href",
      "/bot/11111111-1111-4111-8111-111111111111",
    );
    expect(list.getByRole("link", { name: "Review" })).toHaveAttribute(
      "href",
      "/bot/33333333-3333-4333-8333-333333333333/review",
    );
    expect(list.getByText("Lost by resignation")).toBeVisible();

    await userEvent.click(
      list.getAllByRole("button", { name: /^Delete the game/u })[0] as HTMLElement,
    );
    await userEvent.click(list.getByRole("button", { name: "Delete" }));

    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });
});
