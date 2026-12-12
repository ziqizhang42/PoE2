import { describe, expect, it } from "vitest";

import { UNTIMED, timedControl, type TimedTimeControl } from "@poe2/protocol";
import { parseSquare, STANDARD_VARIANT, type Square, type Variant } from "@poe2/rules";

import {
  botGameRecord,
  botGameTurn,
  humanClockAt,
  isBotTurn,
  isHumanTurn,
  playBotGameMove,
  resignBotGame,
  settleBotGame,
  startBotGame,
  type BotGame,
} from "./bot-game.ts";
import { DEFAULT_BOT_OPPONENT } from "./bot-opponent.ts";

const START = Date.UTC(2026, 11, 1);
const ONE_MINUTE_PLUS_TWO = timedControl(60_000, 2_000) as TimedTimeControl;

function square(text: string, size = 7): Square {
  const parsed = parseSquare(text, size);
  if (parsed === null) {
    throw new Error(`not a square: ${text}`);
  }
  return parsed;
}

function newGame(overrides: Partial<Parameters<typeof startBotGame>[0]> = {}): BotGame {
  return startBotGame({
    id: "game-1",
    now: START,
    variant: STANDARD_VARIANT,
    humanSeat: 1,
    opponent: DEFAULT_BOT_OPPONENT,
    timeControl: ONE_MINUTE_PLUS_TWO,
    ...overrides,
  });
}

function play(game: BotGame, text: string, at: number): BotGame {
  const next = playBotGameMove(game, square(text, game.variant.boardSize), at);
  if (next === null) {
    throw new Error(`${text} was refused`);
  }
  return next;
}

describe("a game against the bot", () => {
  it("starts on your full clock, with Player 1 to move", () => {
    const game = newGame({ humanSeat: 2 });

    expect(game.remainingMs).toBe(60_000);
    expect(botGameTurn(game)).toBe(1);
    expect(isBotTurn(game)).toBe(true);
    expect(isHumanTurn(game)).toBe(false);
  });

  it("has no clock when untimed", () => {
    const game = newGame({ timeControl: UNTIMED });

    expect(game.remainingMs).toBeNull();
    expect(humanClockAt(game, START + 999_999)).toBeNull();
  });

  it("runs your clock on your turn only, and adds the increment after your move", () => {
    const game = newGame();

    expect(humanClockAt(game, START + 10_000)).toBe(50_000);

    const yours = play(game, "d4", START + 10_000);
    expect(yours.remainingMs).toBe(52_000);
    expect(yours.moveTimesMs).toEqual([10_000]);
    // The bot's turn: your clock stands still however long it thinks.
    expect(humanClockAt(yours, START + 70_000)).toBe(52_000);

    const theirs = play(yours, "a1", START + 13_000);
    expect(theirs.remainingMs).toBe(52_000);
    expect(theirs.moveTimesMs).toEqual([10_000, 3_000]);
    expect(theirs.turnStartedAt).toBe(START + 13_000);
    expect(humanClockAt(theirs, START + 20_000)).toBe(45_000);
  });

  it("refuses an occupied square and any move once the game is over", () => {
    const game = play(newGame(), "d4", START + 1_000);

    expect(playBotGameMove(game, square("d4"), START + 2_000)).toBeNull();

    const resigned = resignBotGame(game, START + 2_000);
    expect(playBotGameMove(resigned, square("a1"), START + 3_000)).toBeNull();
  });

  it("loses on time once your clock is spent, even while the page was closed", () => {
    const game = newGame();

    expect(settleBotGame(game, START + 59_999)).toBe(game);

    const settled = settleBotGame(game, START + 3_600_000);
    expect(settled.outcome).toEqual({
      reason: "timeout",
      winner: 2,
      finishedAt: START + 60_000,
    });
    expect(settled.remainingMs).toBe(0);
  });

  it("turns a move made after your clock ran out into a loss on time", () => {
    const late = playBotGameMove(newGame(), square("d4"), START + 61_000);

    expect(late?.moves).toEqual([]);
    expect(late?.outcome?.reason).toBe("timeout");
  });

  it("stops your clock where it was when you resign", () => {
    const resigned = resignBotGame(newGame(), START + 15_000);

    expect(resigned.outcome).toEqual({
      reason: "resignation",
      winner: 2,
      finishedAt: START + 15_000,
    });
    expect(resigned.remainingMs).toBe(45_000);
  });

  it("decides a full board on points, after the handicap", () => {
    const threeByThree: Variant = { boardSize: 3, handicapHalfPoints: 14 };
    let game = newGame({ variant: threeByThree, timeControl: UNTIMED });
    for (const [index, move] of ["b2", "a1", "c1", "a3", "a2", "c3", "b3", "b1", "c2"].entries()) {
      game = play(game, move, START + index * 1_000);
    }

    expect(game.outcome?.reason).toBe("board_full");
    expect(botGameTurn(game)).toBeNull();
  });

  it("reads as a finished record for the replay, without clocks", () => {
    const resigned = resignBotGame(play(newGame(), "d4", START + 1_000), START + 2_000);
    if (resigned.outcome === null) {
      throw new Error("the game did not finish");
    }

    const record = botGameRecord({ ...resigned, outcome: resigned.outcome });

    expect(record).toMatchObject({
      id: "game-1",
      rated: false,
      clockHistory: null,
      outcome: {
        reason: "resignation",
        winner: 2,
        finishedAt: new Date(START + 2_000).toISOString(),
      },
    });
    expect(record.moves).toHaveLength(1);
  });
});
