import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { normalizeUsername } from "@poe2/protocol";
import {
  BASE_CONSTANTS,
  isValidBase,
  MAX_BOARD_SIZE,
  MAX_HANDICAP_HALF_POINTS,
  MIN_BOARD_SIZE,
  MIN_HANDICAP_HALF_POINTS,
} from "@poe2/rules";

import { readDatabaseConfig } from "../config/database.js";
import { createDatabaseClient } from "./client.js";
import { gameMoves, games, users } from "./schema.js";

const database = createDatabaseClient(readDatabaseConfig(process.env));
const FINISHED_AT = new Date("2026-08-04T12:00:00.000Z");

let playerOneId = "";
let playerTwoId = "";

beforeEach(async () => {
  await database.db.delete(users);
  const inserted = await database.db
    .insert(users)
    .values([
      {
        username: "Variant_One",
        normalizedUsername: normalizeUsername("Variant_One"),
        passwordHash: "not-used",
      },
      {
        username: "Variant_Two",
        normalizedUsername: normalizeUsername("Variant_Two"),
        passwordHash: "not-used",
      },
    ])
    .returning({ id: users.id, username: users.username });

  playerOneId = inserted.find((row) => row.username === "Variant_One")?.id ?? "";
  playerTwoId = inserted.find((row) => row.username === "Variant_Two")?.id ?? "";
  if (playerOneId.length === 0 || playerTwoId.length === 0) {
    throw new Error("expected variant-constraint users to be inserted");
  }
});

afterAll(() => database.close());

function waitingValues(overrides: Partial<typeof games.$inferInsert> = {}) {
  return { playerOneId, creatorId: playerOneId, ...overrides };
}

function finishedValues(overrides: Partial<typeof games.$inferInsert> = {}) {
  return {
    playerOneId,
    creatorId: playerOneId,
    playerTwoId,
    status: "finished" as const,
    revision: 2,
    activatedRevision: 1,
    finishedAt: FINISHED_AT,
    outcomeReason: "board_full" as const,
    winner: 1,
    ...overrides,
  };
}

describe("variant migration constraints", () => {
  it("reads a bare insert as the standard game, 7×7 with 7 points under base 2", async () => {
    const [row] = await database.db.insert(games).values(waitingValues()).returning({
      boardSize: games.boardSize,
      handicap: games.handicapHalfPoints,
      base: games.base,
    });

    expect(row).toEqual({ boardSize: 7, handicap: 14, base: "2" });
  });

  it("takes a base just when the rules do", async () => {
    const written = ["1", "1.05", "1.5", "1.7", "2", "2.25", "3.99", "4", ...BASE_CONSTANTS];
    const unwritten = ["0.9", "1.50", "2.0", "4.01", "5", "1.005", "01.5", "tau", "", "PHI"];
    for (const base of written) {
      expect(isValidBase(base)).toBe(true);
      await database.db.delete(games);
      await expect(
        database.db.insert(games).values(waitingValues({ base })),
      ).resolves.toBeDefined();
    }
    for (const base of unwritten) {
      expect(isValidBase(base)).toBe(false);
      await database.db.delete(games);
      await expect(database.db.insert(games).values(waitingValues({ base }))).rejects.toThrow();
    }
  });

  // Share edge values with the rules package while testing frozen SQL constraints.
  it.each([
    ["the smallest board", MIN_BOARD_SIZE],
    ["5×5", 5],
    ["the largest board", MAX_BOARD_SIZE],
  ])("accepts %s", async (_label, boardSize) => {
    await expect(
      database.db.insert(games).values(waitingValues({ boardSize })),
    ).resolves.toBeDefined();
  });

  it.each([
    ["below the smallest", MIN_BOARD_SIZE - 2],
    ["above the largest", MAX_BOARD_SIZE + 2],
    ["of even width", 6],
  ])("refuses a board %s", async (_label, boardSize) => {
    await expect(database.db.insert(games).values(waitingValues({ boardSize }))).rejects.toThrow();
  });

  it("accepts every handicap from none to the most and refuses one outside them", async () => {
    for (const handicapHalfPoints of [MIN_HANDICAP_HALF_POINTS, 16, MAX_HANDICAP_HALF_POINTS]) {
      await database.db.delete(games);
      await expect(
        database.db.insert(games).values(waitingValues({ handicapHalfPoints })),
      ).resolves.toBeDefined();
    }
    for (const handicapHalfPoints of [MIN_HANDICAP_HALF_POINTS - 1, MAX_HANDICAP_HALF_POINTS + 1]) {
      await database.db.delete(games);
      await expect(
        database.db.insert(games).values(waitingValues({ handicapHalfPoints })),
      ).rejects.toThrow();
    }
  });

  it("refuses a rated game on anything but the standard board, handicap and base", async () => {
    const rated = { rated: true, initialTimeMs: 300_000, incrementMs: 3_000 };

    await expect(
      database.db.insert(games).values(waitingValues({ ...rated, boardSize: 5 })),
    ).rejects.toThrow();
    await expect(
      database.db.insert(games).values(waitingValues({ ...rated, handicapHalfPoints: 12 })),
    ).rejects.toThrow();
    await expect(
      database.db.insert(games).values(waitingValues({ ...rated, base: "e" })),
    ).rejects.toThrow();
    await expect(database.db.insert(games).values(waitingValues(rated))).resolves.toBeDefined();
  });

  it("keeps the rated games played at 5½ points, the standard before 7", async () => {
    const rated = { rated: true, initialTimeMs: 300_000, incrementMs: 3_000 };

    await expect(
      database.db.insert(games).values(waitingValues({ ...rated, handicapHalfPoints: 11 })),
    ).resolves.toBeDefined();
    await database.db.delete(games);
    await expect(
      database.db.insert(games).values(waitingValues({ ...rated, handicapHalfPoints: 14 })),
    ).resolves.toBeDefined();
  });

  it("lets a full board finish with no winner, as a draw", async () => {
    await expect(
      database.db
        .insert(games)
        .values(finishedValues({ boardSize: 5, handicapHalfPoints: 16, winner: null })),
    ).resolves.toBeDefined();
  });

  it.each(["resignation", "timeout"] as const)(
    "refuses a game that ended by %s with no winner",
    async (outcomeReason) => {
      // Player 1's clock is empty, so Player 2 is a valid winner either way.
      const ended = (winner: number | null) =>
        finishedValues({
          outcomeReason,
          winner,
          initialTimeMs: 300_000,
          incrementMs: 3_000,
          playerOneRemainingMs: 0,
          playerTwoRemainingMs: 200_000,
          clockStoppedAt: FINISHED_AT,
        });

      await expect(database.db.insert(games).values(ended(2))).resolves.toBeDefined();
      await database.db.delete(games);
      await expect(database.db.insert(games).values(ended(null))).rejects.toThrow();
    },
  );

  it("still refuses a finished game with no outcome at all", async () => {
    await expect(
      database.db.insert(games).values(finishedValues({ outcomeReason: null, winner: null })),
    ).rejects.toThrow();
  });

  it("stores moves anywhere on the largest board and nowhere past it", async () => {
    const [game] = await database.db
      .insert(games)
      .values(waitingValues({ boardSize: MAX_BOARD_SIZE }))
      .returning({ id: games.id });
    if (game === undefined) {
      throw new Error("expected the game to be inserted");
    }
    const last = MAX_BOARD_SIZE - 1;

    await expect(
      database.db
        .insert(gameMoves)
        .values({ gameId: game.id, ply: MAX_BOARD_SIZE ** 2 - 1, row: last, col: last }),
    ).resolves.toBeDefined();
    await expect(
      database.db
        .insert(gameMoves)
        .values({ gameId: game.id, ply: MAX_BOARD_SIZE ** 2, row: 0, col: 0 }),
    ).rejects.toThrow();
    await expect(
      database.db
        .insert(gameMoves)
        .values({ gameId: game.id, ply: 0, row: MAX_BOARD_SIZE, col: 0 }),
    ).rejects.toThrow();
    await expect(
      database.db
        .insert(gameMoves)
        .values({ gameId: game.id, ply: 0, row: 0, col: MAX_BOARD_SIZE }),
    ).rejects.toThrow();
  });
});
