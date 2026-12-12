import { describe, expect, it, vi } from "vitest";

import { UNTIMED, timedControl, type TimedTimeControl } from "@poe2/protocol";
import { parseSquare, STANDARD_VARIANT } from "@poe2/rules";

import type { KeyValueStore } from "../../theme/theme.ts";
import { playBotGameMove, resignBotGame, startBotGame, type BotGame } from "./bot-game.ts";
import {
  BOT_GAMES_STORAGE_KEY,
  BOT_SETUP_STORAGE_KEY,
  browserBotGameStore,
  MAX_KEPT_FINISHED_GAMES,
  readBotSetup,
  writeBotSetup,
} from "./bot-game-storage.ts";
import { DEFAULT_BOT_OPPONENT } from "./bot-opponent.ts";

const START = Date.UTC(2026, 11, 1);

function memoryStore(): KeyValueStore & { readonly values: Map<string, string> } {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

function game(id: string, createdAt = START): BotGame {
  return startBotGame({
    id,
    now: createdAt,
    variant: STANDARD_VARIANT,
    humanSeat: 1,
    opponent: DEFAULT_BOT_OPPONENT,
    timeControl: timedControl(60_000, 0) as TimedTimeControl,
  });
}

function withMove(saved: BotGame, text: string, at: number): BotGame {
  const square = parseSquare(text, saved.variant.boardSize);
  const next = square === null ? null : playBotGameMove(saved, square, at);
  if (next === null) {
    throw new Error(`${text} was refused`);
  }
  return next;
}

function noEvents() {
  return { addEventListener: vi.fn(), removeEventListener: vi.fn() };
}

describe("the games kept against the bot", () => {
  it("keeps a game across reads, moves and all", () => {
    const backing = memoryStore();
    const played = withMove(game("a"), "d4", START + 2_000);

    browserBotGameStore(backing, noEvents()).save(played);

    expect(browserBotGameStore(backing, noEvents()).game("a")).toEqual(played);
  });

  it("returns the same list until something changes", () => {
    const store = browserBotGameStore(memoryStore(), noEvents());
    store.save(game("a"));

    expect(store.games()).toBe(store.games());
  });

  it("lists the newest game first", () => {
    const store = browserBotGameStore(memoryStore(), noEvents());
    store.save(game("old", START));
    store.save(game("new", START + 1_000));

    expect(store.games().map((kept) => kept.id)).toEqual(["new", "old"]);
  });

  it("refuses a move against a game another tab has moved on", () => {
    const store = browserBotGameStore(memoryStore(), noEvents());
    const kept = game("a");
    store.save(kept);
    store.save(withMove(kept, "d4", START + 1_000), 0);

    expect(store.save(withMove(kept, "a1", START + 1_000), 0)).toBe(false);
    expect(store.game("a")?.moves).toHaveLength(1);
  });

  it("drops a saved game whose moves are not legal, and keeps the rest", () => {
    const backing = memoryStore();
    browserBotGameStore(backing, noEvents()).save(game("good"));
    const saved = JSON.parse(backing.values.get(BOT_GAMES_STORAGE_KEY) ?? "") as {
      games: Record<string, unknown>[];
    };
    saved.games.push({ ...saved.games[0], id: "bad", moves: ["d4", "d4"], moveTimesMs: [0, 0] });
    saved.games.push({ ...saved.games[0], id: "worse", opponent: { search: "random" } });
    backing.setItem(BOT_GAMES_STORAGE_KEY, JSON.stringify(saved));

    const ids = browserBotGameStore(backing, noEvents())
      .games()
      .map((kept) => kept.id);

    expect(ids).toEqual(["good"]);
  });

  it("reads damaged storage as no games", () => {
    const backing = memoryStore();
    backing.setItem(BOT_GAMES_STORAGE_KEY, "{not json");

    expect(browserBotGameStore(backing, noEvents()).games()).toEqual([]);
  });

  it("keeps every unfinished game but only the newest finished ones", () => {
    const store = browserBotGameStore(memoryStore(), noEvents());
    store.save(game("unfinished", START - 1));
    for (let index = 0; index <= MAX_KEPT_FINISHED_GAMES; index += 1) {
      store.save(resignBotGame(game(`finished-${String(index)}`, START + index), START + index));
    }

    const ids = store.games().map((kept) => kept.id);
    expect(ids).toHaveLength(MAX_KEPT_FINISHED_GAMES + 1);
    expect(ids).toContain("unfinished");
    expect(ids).not.toContain("finished-0");
  });

  it("forgets a game", () => {
    const store = browserBotGameStore(memoryStore(), noEvents());
    store.save(game("a"));
    store.save(game("b"));

    store.remove("a");

    expect(store.games().map((kept) => kept.id)).toEqual(["b"]);
  });

  it("tells its listeners about a change here and in another tab", () => {
    const events = new EventTarget();
    const store = browserBotGameStore(memoryStore(), events);
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    store.save(game("a"));
    events.dispatchEvent(Object.assign(new Event("storage"), { key: BOT_GAMES_STORAGE_KEY }));
    events.dispatchEvent(Object.assign(new Event("storage"), { key: "something-else" }));

    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    store.save(game("b"));
    expect(listener).toHaveBeenCalledTimes(2);
  });
});

describe("the last setup", () => {
  it("is read back as it was written", () => {
    const backing = memoryStore();
    const setup = {
      seat: "random" as const,
      variant: { boardSize: 5, handicapHalfPoints: 20 },
      opponent: { search: "mcts" as const, limit: { kind: "time" as const, timeMs: 2_000 } },
      timeControl: UNTIMED,
    };

    writeBotSetup(setup, backing);

    expect(readBotSetup(backing)).toEqual(setup);
  });

  it("is ignored when it holds a choice this page no longer offers", () => {
    const backing = memoryStore();
    backing.setItem(
      BOT_SETUP_STORAGE_KEY,
      JSON.stringify({
        seat: 1,
        variant: STANDARD_VARIANT,
        opponent: { search: "minimax", limit: { kind: "nodes", nodes: 12_345 } },
        timeControl: UNTIMED,
      }),
    );

    expect(readBotSetup(backing)).toBeNull();
  });
});
