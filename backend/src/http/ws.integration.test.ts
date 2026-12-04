import { randomUUID } from "node:crypto";
import { Buffer } from "node:buffer";

import {
  AuthSessionResponseSchema,
  WS_PROTOCOL_VERSION,
  WsServerMessageSchema,
  type AuthUser,
  type GameSnapshot,
  type PlayerStatus,
  type WsServerMessage,
} from "@poe2/protocol";
import { PLAYER_ONE, STANDARD_VARIANT } from "@poe2/rules";
import type { FastifyInstance } from "fastify";
import type { WebSocket } from "ws";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";

import { createKdfExecutor } from "../auth/kdf-executor.js";
import { createPasswordHasher } from "../auth/password.js";
import { createAuthRepository } from "../auth/repository.js";
import { createAuthService, type AuthService } from "../auth/service.js";
import { buildApp } from "../app.js";
import { readAuthConfig } from "../config/auth.js";
import { readDatabaseConfig } from "../config/database.js";
import { createDatabaseClient } from "../db/client.js";
import { users } from "../db/schema.js";
import { createGameRepository } from "../game/repository.js";
import { createGameService, type GameService } from "../game/service.js";
import { readWebSocketLimitsConfig, type WebSocketLimitsConfig } from "../config/ws-limits.js";
import { createFakeClock } from "../limits/test-doubles.js";
import {
  createWebSocketLimits,
  type WebSocketLimits,
  type WebSocketLimitsSeams,
} from "../limits/websocket-limits.js";
import { createPlayerRepository } from "../player/repository.js";
import { createPlayerStatusService } from "../player/status-service.js";
import { authPlugin } from "./auth.js";
import { createConnectionHub } from "./ws-hub.js";
import { registerWebSocket, WS_ROUTE } from "./ws.js";

const PASSWORD = "correct horse battery staple";
const ALLOWED_ORIGIN = "http://localhost:5173";
const WAIT_TIMEOUT_MS = 5_000;

const database = createDatabaseClient(readDatabaseConfig(process.env));
const authConfig = readAuthConfig({ NODE_ENV: "test" });
const authService = createAuthService(
  createAuthRepository(database.db),
  createPasswordHasher(createKdfExecutor({ maxConcurrent: 2, maxQueued: 16 })),
);
const realGameService = createGameService(createGameRepository(database.db));
const hub = createConnectionHub();
const playerStatusService = createPlayerStatusService(createPlayerRepository(database.db), hub);
const app = buildApp();

/** Real but generous limits for tests not specifically exercising a ceiling. */
function testLimitsConfig(overrides: Partial<WebSocketLimitsConfig> = {}): WebSocketLimitsConfig {
  return {
    ...readWebSocketLimitsConfig({}),
    userCommands: { capacity: 10_000, refillPerSecond: 1_000 },
    addressCommands: { capacity: 10_000, refillPerSecond: 1_000 },
    connections: { maxPerUser: 64, maxPerAddress: 512 },
    maxPendingCommands: 256,
    ...overrides,
  };
}

function testLimits(overrides: Partial<WebSocketLimitsConfig> = {}): WebSocketLimits {
  return createWebSocketLimits(testLimitsConfig(overrides));
}

app.register(authPlugin, {
  ...authConfig,
  service: authService,
  onRegistered: () => {
    hub.broadcast({ type: "players.changed" });
  },
});

await registerWebSocket(app, {
  ...authConfig,
  allowedOrigins: [ALLOWED_ORIGIN],
  authService,
  gameService: realGameService,
  hub,
  playerStatusService,
  limits: testLimits(),
});

await app.ready();

/**
 * The auth routes rate-limit per client address, and the limiter's memory
 * outlives a test, so every registration comes from an address of its own.
 */
let addressCounter = 0;

function nextAddress(): string {
  addressCounter += 1;
  return `10.0.${Math.floor(addressCounter / 250)}.${addressCounter % 250}`;
}

interface Account {
  readonly user: AuthUser;
  readonly cookie: string;
}

interface Client {
  readonly socket: WebSocket;
  /** Server frames that failed `WsServerMessageSchema`; must stay empty. */
  readonly invalid: string[];
  next(): Promise<WsServerMessage>;
  nextPlayerMessage(): Promise<Extract<WsServerMessage, { type: `players.${string}` }>>;
  receivedTypes(): readonly WsServerMessage["type"][];
  pendingPlayerMessages(): number;
  pending(): number;
  closed(): Promise<{ readonly code: number }>;
  close(): void;
}

const openClients: Client[] = [];

beforeEach(async () => {
  await database.db.delete(users);
});

afterEach(async () => {
  for (const client of openClients.splice(0)) {
    client.close();
  }

  await waitUntil(() => hub.totalConnections() === 0);
});

afterAll(async () => {
  await app.close();
  await database.close();
});

async function waitUntil(predicate: () => boolean, timeoutMs = WAIT_TIMEOUT_MS): Promise<void> {
  const deadline = Date.now() + timeoutMs;

  while (!predicate()) {
    if (Date.now() > deadline) {
      throw new Error("timed out waiting for a condition");
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

/** Gives the server room to send anything it should not have sent. */
function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 100));
}

async function register(username: string): Promise<Account> {
  const response = await app.inject({
    method: "POST",
    url: "/api/auth/register",
    payload: { username, password: PASSWORD },
    remoteAddress: nextAddress(),
  });

  expect(response.statusCode).toBe(201);

  const header = response.headers["set-cookie"];
  const cookie = (Array.isArray(header) ? header[0] : header)?.split(";")[0];
  if (cookie === undefined) {
    throw new Error("expected a session cookie");
  }

  return { user: AuthSessionResponseSchema.parse(response.json()).user, cookie };
}

async function connect(
  account: Account,
  origin = ALLOWED_ORIGIN,
  target: FastifyInstance = app,
): Promise<Client> {
  const messages: WsServerMessage[] = [];
  const playerMessages: Extract<WsServerMessage, { type: `players.${string}` }>[] = [];
  const allMessages: WsServerMessage[] = [];
  const invalid: string[] = [];
  let closeCode: number | null = null;
  let cursor = 0;
  let playerCursor = 0;

  const socket = await target.injectWS(
    WS_ROUTE,
    { headers: { cookie: account.cookie, origin } },
    {
      // Listeners are attached before the socket opens, so the first frames the
      // server pushes on connection cannot be missed.
      onInit: (ws) => {
        ws.on("message", (data: Buffer) => {
          const text = data.toString("utf8");
          const parsed = WsServerMessageSchema.safeParse(JSON.parse(text) as unknown);

          if (parsed.success) {
            allMessages.push(parsed.data);
            if (parsed.data.type === "players.status" || parsed.data.type === "players.changed") {
              playerMessages.push(parsed.data);
            } else {
              messages.push(parsed.data);
            }
          } else {
            invalid.push(text);
          }
        });

        ws.on("close", (code: number) => {
          closeCode = code;
        });
      },
    },
  );

  const client: Client = {
    socket,
    invalid,

    async next() {
      await waitUntil(() => messages.length > cursor);
      const message = messages[cursor];
      cursor += 1;

      if (message === undefined) {
        throw new Error("expected a message");
      }

      return message;
    },

    async nextPlayerMessage() {
      await waitUntil(() => playerMessages.length > playerCursor);
      const message = playerMessages[playerCursor];
      playerCursor += 1;
      if (message === undefined) {
        throw new Error("expected a player message");
      }
      return message;
    },

    receivedTypes: () => allMessages.map((message) => message.type),

    pending: () => messages.length - cursor,
    pendingPlayerMessages: () => playerMessages.length - playerCursor,

    async closed() {
      await waitUntil(() => closeCode !== null);
      return { code: closeCode ?? 0 };
    },

    // `injectWS` splices the two ends together with in-memory streams that
    // never finish a graceful closing handshake, so a plain `close()` would
    // leave the server waiting. Terminating drops the transport, which is what
    // a disappearing browser looks like anyway.
    close: () => socket.terminate(),
  };

  openClients.push(client);
  return client;
}

function send(client: Client, message: Record<string, unknown>): void {
  client.socket.send(JSON.stringify(message));
}

/** Consumes the whole opening sequence and returns the restored games. */
async function readOpeningState(
  client: Client,
  user: AuthUser,
  openGameCount = 0,
): Promise<{
  lobbies: readonly unknown[];
  games: GameSnapshot[];
  playerStatuses: readonly PlayerStatus[];
}> {
  const ready = await client.next();
  expect(ready).toEqual({
    type: "session.ready",
    protocolVersion: WS_PROTOCOL_VERSION,
    user,
  });

  const lobby = await client.next();
  if (lobby.type !== "lobby.snapshot") {
    throw new Error(`expected lobby.snapshot, got ${lobby.type}`);
  }

  const games: GameSnapshot[] = [];
  for (let index = 0; index < openGameCount; index += 1) {
    const snapshot = await client.next();
    if (snapshot.type !== "game.snapshot") {
      throw new Error(`expected game.snapshot, got ${snapshot.type}`);
    }
    games.push(snapshot.game);
  }

  const players = await client.nextPlayerMessage();
  if (players.type !== "players.status") {
    throw new Error(`expected players.status, got ${players.type}`);
  }

  expect(await client.next()).toEqual({ type: "session.synced" });

  return { lobbies: lobby.lobbies, games, playerStatuses: players.players };
}

async function expectGameSnapshot(client: Client): Promise<GameSnapshot> {
  const message = await client.next();
  if (message.type !== "game.snapshot") {
    throw new Error(`expected game.snapshot, got ${message.type}`);
  }

  return message.game;
}

async function expectLobbySnapshot(client: Client): Promise<readonly unknown[]> {
  const message = await client.next();
  if (message.type !== "lobby.snapshot") {
    throw new Error(`expected lobby.snapshot, got ${message.type}`);
  }

  return message.lobbies;
}

async function nextPlayerStatus(client: Client): Promise<readonly PlayerStatus[]> {
  for (;;) {
    const message = await client.nextPlayerMessage();
    if (message.type === "players.status") {
      return message.players;
    }
  }
}

async function drainPlayerMessages(client: Client): Promise<void> {
  await settle();
  while (client.pendingPlayerMessages() > 0) {
    await client.nextPlayerMessage();
  }
}

describe("upgrade authentication", () => {
  it("refuses an upgrade with no session cookie", async () => {
    await expect(app.injectWS(WS_ROUTE, { headers: { origin: ALLOWED_ORIGIN } })).rejects.toThrow(
      "401",
    );
  });

  it("refuses an upgrade whose session is not valid", async () => {
    await expect(
      app.injectWS(WS_ROUTE, {
        headers: { origin: ALLOWED_ORIGIN, cookie: "poe2_session=not-a-real-token" },
      }),
    ).rejects.toThrow("401");
  });

  it("refuses a wrong or missing browser origin", async () => {
    const alice = await register("Alice");

    await expect(
      app.injectWS(WS_ROUTE, {
        headers: { origin: "http://evil.example", cookie: alice.cookie },
      }),
    ).rejects.toThrow("403");

    await expect(app.injectWS(WS_ROUTE, { headers: { cookie: alice.cookie } })).rejects.toThrow(
      "403",
    );
  });

  it("accepts an authenticated upgrade from the allowed origin", async () => {
    const alice = await register("Alice");
    const client = await connect(alice);

    const { lobbies, games, playerStatuses } = await readOpeningState(client, alice.user);

    expect(lobbies).toEqual([]);
    expect(games).toEqual([]);
    expect(playerStatuses).toEqual([{ id: alice.user.id, online: true, activity: null }]);
    expect(client.receivedTypes()).toEqual([
      "session.ready",
      "lobby.snapshot",
      "players.status",
      "session.synced",
    ]);
    expect(client.invalid).toEqual([]);
    expect(hub.connectionCount(alice.user.id)).toBe(1);
  });
});

describe("player presence and activity", () => {
  it("deduplicates tabs and broadcasts only first-connect and last-disconnect presence", async () => {
    const alice = await register("Alice");
    const bob = await register("Bob");
    const observer = await connect(bob);
    await readOpeningState(observer, bob.user);
    await drainPlayerMessages(observer);

    const first = await connect(alice);
    await readOpeningState(first, alice.user);
    expect(await nextPlayerStatus(observer)).toEqual(
      [
        { id: bob.user.id, online: true, activity: null },
        { id: alice.user.id, online: true, activity: null },
      ].sort((left, right) => left.id.localeCompare(right.id)),
    );

    const second = await connect(alice);
    await readOpeningState(second, alice.user);
    await settle();
    expect(observer.pendingPlayerMessages()).toBe(0);

    first.close();
    await waitUntil(() => hub.connectionCount(alice.user.id) === 1);
    await settle();
    expect(observer.pendingPlayerMessages()).toBe(0);

    second.close();
    await waitUntil(() => hub.connectionCount(alice.user.id) === 0);
    expect(await nextPlayerStatus(observer)).toEqual([
      { id: bob.user.id, online: true, activity: null },
    ]);
  });

  it("retains an offline player's authoritative open-room activity", async () => {
    const alice = await register("Alice");
    const bob = await register("Bob");
    const aliceClient = await connect(alice);
    const bobClient = await connect(bob);
    await readOpeningState(aliceClient, alice.user);
    await readOpeningState(bobClient, bob.user);
    await Promise.all([drainPlayerMessages(aliceClient), drainPlayerMessages(bobClient)]);

    send(aliceClient, {
      type: "lobby.create",
      requestId: randomUUID(),
      rated: false,
      creatorSeat: PLAYER_ONE,
      timeControl: { kind: "untimed", initialMs: null, incrementMs: null },
      variant: STANDARD_VARIANT,
    });
    await aliceClient.next();
    await expectGameSnapshot(aliceClient);
    await expectLobbySnapshot(aliceClient);
    await expectLobbySnapshot(bobClient);
    expect(await nextPlayerStatus(bobClient)).toContainEqual({
      id: alice.user.id,
      online: true,
      activity: "open_room",
    });

    aliceClient.close();
    await waitUntil(() => hub.connectionCount(alice.user.id) === 0);

    expect(await nextPlayerStatus(bobClient)).toContainEqual({
      id: alice.user.id,
      online: false,
      activity: "open_room",
    });
  });

  it("broadcasts complete replacements through join, decline, and cancellation", async () => {
    const alice = await register("Alice");
    const bob = await register("Bob");
    const aliceClient = await connect(alice);
    const bobClient = await connect(bob);
    await readOpeningState(aliceClient, alice.user);
    await readOpeningState(bobClient, bob.user);
    await Promise.all([drainPlayerMessages(aliceClient), drainPlayerMessages(bobClient)]);

    send(aliceClient, {
      type: "lobby.create",
      requestId: randomUUID(),
      rated: false,
      creatorSeat: PLAYER_ONE,
      timeControl: { kind: "untimed", initialMs: null, incrementMs: null },
      variant: STANDARD_VARIANT,
    });
    await aliceClient.next();
    const created = await expectGameSnapshot(aliceClient);
    await expectLobbySnapshot(aliceClient);
    await expectLobbySnapshot(bobClient);
    expect(await nextPlayerStatus(aliceClient)).toContainEqual({
      id: alice.user.id,
      online: true,
      activity: "open_room",
    });
    await nextPlayerStatus(bobClient);

    send(bobClient, { type: "lobby.join", requestId: randomUUID(), gameId: created.id });
    await bobClient.next();
    const joined = await expectGameSnapshot(bobClient);
    await expectGameSnapshot(aliceClient);
    await expectLobbySnapshot(bobClient);
    await expectLobbySnapshot(aliceClient);
    expect(await nextPlayerStatus(aliceClient)).toEqual(
      [
        { id: bob.user.id, online: true, activity: "in_game" },
        { id: alice.user.id, online: true, activity: "in_game" },
      ].sort((left, right) => left.id.localeCompare(right.id)),
    );
    await nextPlayerStatus(bobClient);

    if (joined.status !== "ready_check") {
      throw new Error(`expected ready_check, got ${joined.status}`);
    }
    send(bobClient, {
      type: "game.decline",
      requestId: randomUUID(),
      gameId: joined.id,
      readyCheckGeneration: joined.readyCheck.generation,
    });
    await bobClient.next();
    await bobClient.next();
    await expectGameSnapshot(aliceClient);
    await expectLobbySnapshot(bobClient);
    await expectLobbySnapshot(aliceClient);
    expect(await nextPlayerStatus(bobClient)).toEqual(
      [
        { id: bob.user.id, online: true, activity: null },
        { id: alice.user.id, online: true, activity: "open_room" },
      ].sort((left, right) => left.id.localeCompare(right.id)),
    );
    await nextPlayerStatus(aliceClient);

    send(aliceClient, { type: "lobby.cancel", requestId: randomUUID(), gameId: created.id });
    await aliceClient.next();
    await aliceClient.next();
    await expectLobbySnapshot(aliceClient);
    await expectLobbySnapshot(bobClient);
    expect(await nextPlayerStatus(aliceClient)).toEqual(
      [
        { id: bob.user.id, online: true, activity: null },
        { id: alice.user.id, online: true, activity: null },
      ].sort((left, right) => left.id.localeCompare(right.id)),
    );
  });

  it("announces registration and a rated result as directory changes", async () => {
    const alice = await register("Alice");
    const aliceClient = await connect(alice);
    await readOpeningState(aliceClient, alice.user);
    await drainPlayerMessages(aliceClient);

    const bob = await register("Bob");
    expect(await aliceClient.nextPlayerMessage()).toEqual({ type: "players.changed" });

    const bobClient = await connect(bob);
    await readOpeningState(bobClient, bob.user);
    await nextPlayerStatus(aliceClient);
    const game = await startGameThrough(aliceClient, bobClient, alice, bob, {
      rated: true,
      timeControl: { kind: "timed", initialMs: 300_000, incrementMs: 3_000 },
    });
    await Promise.all([drainPlayerMessages(aliceClient), drainPlayerMessages(bobClient)]);

    send(aliceClient, {
      type: "game.resign",
      requestId: randomUUID(),
      gameId: game.id,
      expectedRevision: game.revision,
    });
    await aliceClient.next();
    await expectGameSnapshot(aliceClient);
    await expectGameSnapshot(bobClient);

    expect(await aliceClient.nextPlayerMessage()).toEqual({ type: "players.changed" });
    expect(await bobClient.nextPlayerMessage()).toEqual({ type: "players.changed" });
    expect(await nextPlayerStatus(aliceClient)).toEqual(
      [
        { id: bob.user.id, online: true, activity: null },
        { id: alice.user.id, online: true, activity: null },
      ].sort((left, right) => left.id.localeCompare(right.id)),
    );
  });
});

describe("frame handling", () => {
  it("rejects frames it cannot correlate with a null request ID", async () => {
    const alice = await register("Alice");
    const client = await connect(alice);
    await readOpeningState(client, alice.user);

    client.socket.send("this is not json");
    client.socket.send(
      JSON.stringify({ type: "lobby.create", requestId: "not-a-uuid", rated: false }),
    );
    client.socket.send(JSON.stringify(["lobby.create"]));
    client.socket.send(JSON.stringify({ requestId: 17 }));

    for (let index = 0; index < 4; index += 1) {
      expect(await client.next()).toMatchObject({
        type: "command.rejected",
        requestId: null,
        code: "invalid_message",
      });
    }
  });

  it.each([
    ["an unknown command type", (requestId: string) => ({ type: "lobby.destroy", requestId })],
    [
      "an out-of-bounds square",
      (requestId: string) => ({
        type: "game.move",
        requestId,
        gameId: randomUUID(),
        expectedRevision: 0,
        square: { row: 11, col: 0 },
      }),
    ],
    [
      "a negative revision",
      (requestId: string) => ({
        type: "game.move",
        requestId,
        gameId: randomUUID(),
        expectedRevision: -1,
        square: { row: 0, col: 0 },
      }),
    ],
  ])("recovers the request ID from a frame carrying %s", async (_label, build) => {
    const alice = await register("Alice");
    const client = await connect(alice);
    await readOpeningState(client, alice.user);

    const requestId = randomUUID();
    send(client, build(requestId));

    expect(await client.next()).toMatchObject({
      type: "command.rejected",
      requestId,
      code: "invalid_message",
    });
  });

  it("rejects a binary frame", async () => {
    const alice = await register("Alice");
    const client = await connect(alice);
    await readOpeningState(client, alice.user);

    client.socket.send(Buffer.from([0x01, 0x02, 0x03]));

    expect(await client.next()).toMatchObject({
      type: "command.rejected",
      requestId: null,
      code: "invalid_message",
    });
  });

  it("rejects extra properties rather than acting on them", async () => {
    const alice = await register("Alice");
    const client = await connect(alice);
    await readOpeningState(client, alice.user);

    const requestId = randomUUID();
    send(client, { type: "lobby.create", requestId, asPlayer: 2 });

    expect(await client.next()).toMatchObject({
      type: "command.rejected",
      requestId,
      code: "invalid_message",
    });
  });
});

describe("lobby and game lifecycle", () => {
  it("carries two players from an open lobby to a played move", async () => {
    const alice = await register("Alice");
    const bob = await register("Bob");
    const aliceClient = await connect(alice);
    const bobClient = await connect(bob);

    await readOpeningState(aliceClient, alice.user);
    await readOpeningState(bobClient, bob.user);

    const createId = randomUUID();
    send(aliceClient, {
      type: "lobby.create",
      requestId: createId,
      rated: false,
      creatorSeat: PLAYER_ONE,
      timeControl: { kind: "untimed", initialMs: null, incrementMs: null },
      variant: STANDARD_VARIANT,
    });

    expect(await aliceClient.next()).toEqual({ type: "command.accepted", requestId: createId });
    const created = await expectGameSnapshot(aliceClient);
    expect(created).toMatchObject({
      status: "waiting",
      revision: 0,
      players: { playerOne: alice.user, playerTwo: null },
    });

    // Both connected users see the new lobby.
    expect(await expectLobbySnapshot(aliceClient)).toHaveLength(1);
    expect(await expectLobbySnapshot(bobClient)).toEqual([
      {
        id: created.id,
        owner: alice.user,
        creatorSeat: PLAYER_ONE,
        rated: false,
        timeControl: { kind: "untimed", initialMs: null, incrementMs: null },
        variant: STANDARD_VARIANT,
        createdAt: created.createdAt,
      },
    ]);

    const joinId = randomUUID();
    send(bobClient, { type: "lobby.join", requestId: joinId, gameId: created.id });

    expect(await bobClient.next()).toEqual({ type: "command.accepted", requestId: joinId });
    const bobJoined = await expectGameSnapshot(bobClient);
    const aliceJoined = await expectGameSnapshot(aliceClient);

    expect(bobJoined).toEqual(aliceJoined);
    expect(bobJoined).toMatchObject({
      status: "ready_check",
      revision: 1,
      sideToMove: null,
      players: { playerOne: alice.user, playerTwo: bob.user },
      readyCheck: { playerOneReady: false, playerTwoReady: false },
    });
    if (bobJoined.status !== "ready_check") {
      throw new Error(`expected ready_check, got ${bobJoined.status}`);
    }
    const readyCheckGeneration = bobJoined.readyCheck.generation;

    // The lobby is gone for everyone the moment the seat is taken.
    expect(await expectLobbySnapshot(bobClient)).toEqual([]);
    expect(await expectLobbySnapshot(aliceClient)).toEqual([]);

    const aliceReadyId = randomUUID();
    send(aliceClient, {
      type: "game.ready",
      requestId: aliceReadyId,
      gameId: created.id,
      readyCheckGeneration,
    });

    expect(await aliceClient.next()).toEqual({
      type: "command.accepted",
      requestId: aliceReadyId,
    });
    const oneConfirmed = await expectGameSnapshot(aliceClient);
    expect(await expectGameSnapshot(bobClient)).toEqual(oneConfirmed);
    expect(oneConfirmed).toMatchObject({
      status: "ready_check",
      readyCheck: { playerOneReady: true, playerTwoReady: false },
    });

    const bobReadyId = randomUUID();
    send(bobClient, {
      type: "game.ready",
      requestId: bobReadyId,
      gameId: created.id,
      readyCheckGeneration,
    });

    expect(await bobClient.next()).toEqual({ type: "command.accepted", requestId: bobReadyId });
    const bobStarted = await expectGameSnapshot(bobClient);
    const aliceStarted = await expectGameSnapshot(aliceClient);

    expect(bobStarted).toEqual(aliceStarted);
    expect(bobStarted).toMatchObject({
      status: "active",
      revision: 3,
      sideToMove: 1,
      readyCheck: null,
    });

    const moveId = randomUUID();
    send(aliceClient, {
      type: "game.move",
      requestId: moveId,
      gameId: created.id,
      expectedRevision: 3,
      square: { row: 3, col: 3 },
    });

    expect(await aliceClient.next()).toEqual({ type: "command.accepted", requestId: moveId });
    const aliceMoved = await expectGameSnapshot(aliceClient);
    const bobSaw = await expectGameSnapshot(bobClient);

    expect(aliceMoved).toEqual(bobSaw);
    expect(aliceMoved).toMatchObject({
      revision: 4,
      sideToMove: 2,
      moves: [{ row: 3, col: 3 }],
    });
    expect(aliceMoved.board[3 * 7 + 3]).toBe(1);

    expect(aliceClient.invalid).toEqual([]);
    expect(bobClient.invalid).toEqual([]);
  });

  it("rejects a stale and an out-of-turn move without changing the game", async () => {
    const alice = await register("Alice");
    const bob = await register("Bob");
    const aliceClient = await connect(alice);
    const bobClient = await connect(bob);

    await readOpeningState(aliceClient, alice.user);
    await readOpeningState(bobClient, bob.user);

    const game = await startGameThrough(aliceClient, bobClient, alice, bob);

    const outOfTurnId = randomUUID();
    send(bobClient, {
      type: "game.move",
      requestId: outOfTurnId,
      gameId: game.id,
      expectedRevision: game.revision,
      square: { row: 0, col: 0 },
    });

    expect(await bobClient.next()).toMatchObject({
      type: "command.rejected",
      requestId: outOfTurnId,
      code: "not_your_turn",
    });

    const staleId = randomUUID();
    send(aliceClient, {
      type: "game.move",
      requestId: staleId,
      gameId: game.id,
      expectedRevision: game.revision - 1,
      square: { row: 0, col: 0 },
    });

    expect(await aliceClient.next()).toMatchObject({
      type: "command.rejected",
      requestId: staleId,
      code: "stale_game",
    });

    // Neither rejection produced a snapshot, so nothing moved.
    expect(aliceClient.pending()).toBe(0);
    expect(bobClient.pending()).toBe(0);
  });

  it("rejects a move from someone who holds no seat", async () => {
    const alice = await register("Alice");
    const bob = await register("Bob");
    const carol = await register("Carol");
    const aliceClient = await connect(alice);
    const bobClient = await connect(bob);
    const carolClient = await connect(carol);

    await readOpeningState(aliceClient, alice.user);
    await readOpeningState(bobClient, bob.user);
    await readOpeningState(carolClient, carol.user);

    const game = await startGameThrough(aliceClient, bobClient, alice, bob);
    await expectLobbySnapshot(carolClient);
    await expectLobbySnapshot(carolClient);

    const requestId = randomUUID();
    send(carolClient, {
      type: "game.move",
      requestId,
      gameId: game.id,
      expectedRevision: game.revision,
      square: { row: 0, col: 0 },
    });

    expect(await carolClient.next()).toMatchObject({
      type: "command.rejected",
      requestId,
      code: "not_a_player",
    });
  });

  it("closes a cancelled lobby for its owner and clears it for everyone", async () => {
    const alice = await register("Alice");
    const bob = await register("Bob");
    const aliceClient = await connect(alice);
    const bobClient = await connect(bob);

    await readOpeningState(aliceClient, alice.user);
    await readOpeningState(bobClient, bob.user);

    const createId = randomUUID();
    send(aliceClient, {
      type: "lobby.create",
      requestId: createId,
      rated: false,
      creatorSeat: PLAYER_ONE,
      timeControl: { kind: "untimed", initialMs: null, incrementMs: null },
      variant: STANDARD_VARIANT,
    });
    await aliceClient.next();
    const created = await expectGameSnapshot(aliceClient);
    await expectLobbySnapshot(aliceClient);
    expect(await expectLobbySnapshot(bobClient)).toHaveLength(1);

    const cancelId = randomUUID();
    send(aliceClient, { type: "lobby.cancel", requestId: cancelId, gameId: created.id });

    expect(await aliceClient.next()).toEqual({ type: "command.accepted", requestId: cancelId });
    expect(await aliceClient.next()).toEqual({ type: "game.closed", gameId: created.id });
    expect(await expectLobbySnapshot(aliceClient)).toEqual([]);
    expect(await expectLobbySnapshot(bobClient)).toEqual([]);
  });

  it("refuses to let a bystander cancel a lobby", async () => {
    const alice = await register("Alice");
    const bob = await register("Bob");
    const aliceClient = await connect(alice);
    const bobClient = await connect(bob);

    await readOpeningState(aliceClient, alice.user);
    await readOpeningState(bobClient, bob.user);

    send(aliceClient, {
      type: "lobby.create",
      requestId: randomUUID(),
      rated: false,
      creatorSeat: PLAYER_ONE,
      timeControl: { kind: "untimed", initialMs: null, incrementMs: null },
      variant: STANDARD_VARIANT,
    });
    await aliceClient.next();
    const created = await expectGameSnapshot(aliceClient);
    await expectLobbySnapshot(aliceClient);
    await expectLobbySnapshot(bobClient);

    const requestId = randomUUID();
    send(bobClient, { type: "lobby.cancel", requestId, gameId: created.id });

    expect(await bobClient.next()).toMatchObject({
      type: "command.rejected",
      requestId,
      code: "not_lobby_owner",
    });
  });

  it("restores a reconnecting player's open games", async () => {
    const alice = await register("Alice");
    const bob = await register("Bob");
    const aliceClient = await connect(alice);
    const bobClient = await connect(bob);

    await readOpeningState(aliceClient, alice.user);
    await readOpeningState(bobClient, bob.user);

    const game = await startGameThrough(aliceClient, bobClient, alice, bob);

    const reconnected = await connect(alice);
    const opening = await readOpeningState(reconnected, alice.user, 1);

    expect(opening.lobbies).toEqual([]);
    expect(opening.games).toEqual([game]);
    expect(opening.playerStatuses).toEqual(
      [
        { id: bob.user.id, online: true, activity: "in_game" },
        { id: alice.user.id, online: true, activity: "in_game" },
      ].sort((left, right) => left.id.localeCompare(right.id)),
    );
    expect(hub.connectionCount(alice.user.id)).toBe(2);
  });

  it("restores a ready check so a reconnecting player can still confirm", async () => {
    const alice = await register("Alice");
    const bob = await register("Bob");
    const aliceClient = await connect(alice);
    const bobClient = await connect(bob);

    await readOpeningState(aliceClient, alice.user);
    await readOpeningState(bobClient, bob.user);

    send(aliceClient, {
      type: "lobby.create",
      requestId: randomUUID(),
      rated: false,
      creatorSeat: PLAYER_ONE,
      timeControl: { kind: "untimed", initialMs: null, incrementMs: null },
      variant: STANDARD_VARIANT,
    });
    await aliceClient.next();
    const created = await expectGameSnapshot(aliceClient);
    await expectLobbySnapshot(aliceClient);
    await expectLobbySnapshot(bobClient);

    send(bobClient, { type: "lobby.join", requestId: randomUUID(), gameId: created.id });
    await bobClient.next();
    const readyCheck = await expectGameSnapshot(bobClient);
    await expectGameSnapshot(aliceClient);
    await expectLobbySnapshot(bobClient);
    await expectLobbySnapshot(aliceClient);

    const reconnected = await connect(alice);
    const opening = await readOpeningState(reconnected, alice.user, 1);

    if (readyCheck.status !== "ready_check") {
      throw new Error(`expected ready_check, got ${readyCheck.status}`);
    }

    expect(opening.games).toEqual([
      {
        ...readyCheck,
        readyCheck: {
          ...readyCheck.readyCheck,
          serverNow: expect.any(String),
        },
      },
    ]);
    expect(opening.games[0]?.status).toBe("ready_check");
  });
});

describe("session lifetime", () => {
  it("closes the socket once the session has been logged out", async () => {
    const alice = await register("Alice");
    const client = await connect(alice);
    await readOpeningState(client, alice.user);

    const logout = await app.inject({
      method: "DELETE",
      url: "/api/auth/session",
      headers: { cookie: alice.cookie },
    });
    expect(logout.statusCode).toBe(204);

    send(client, {
      type: "lobby.create",
      requestId: randomUUID(),
      rated: false,
      creatorSeat: PLAYER_ONE,
      timeControl: { kind: "untimed", initialMs: null, incrementMs: null },
      variant: STANDARD_VARIANT,
    });

    // Policy violation, and no command was carried out.
    expect(await client.closed()).toEqual({ code: 1008 });
    expect(client.pending()).toBe(0);
  });

  it("forgets a socket once it closes", async () => {
    const alice = await register("Alice");
    const client = await connect(alice);
    await readOpeningState(client, alice.user);

    expect(hub.connectionCount(alice.user.id)).toBe(1);

    client.close();
    await waitUntil(() => hub.connectionCount(alice.user.id) === 0);

    expect(hub.totalConnections()).toBe(0);
  });
});

describe("unexpected failures", () => {
  it("acknowledges a committed command even when publishing it fails", async () => {
    const alice = await register("Alice");
    let listCalls = 0;

    // The lobby broadcast runs only after the game row is committed, so this
    // fails strictly on the far side of acceptance.
    const faulty = await buildFaultyApp(alice, {
      listWaitingLobbies: async () => {
        listCalls += 1;
        if (listCalls > 1) {
          throw new Error("lobby query exploded");
        }
        return realGameService.listWaitingLobbies();
      },
    });

    try {
      const client = await faulty.connect();
      await readOpeningState(client, alice.user);

      const requestId = randomUUID();
      send(client, {
        type: "lobby.create",
        requestId,
        rated: false,
        creatorSeat: PLAYER_ONE,
        timeControl: { kind: "untimed", initialMs: null, incrementMs: null },
        variant: STANDARD_VARIANT,
      });

      expect(await client.next()).toEqual({ type: "command.accepted", requestId });
      const created = await expectGameSnapshot(client);

      expect(created.status).toBe("waiting");

      // The write really did happen, and no rejection chased the acceptance.
      expect(await realGameService.listOpenGames(alice.user.id)).toHaveLength(1);
      await settle();
      expect(client.pending()).toBe(0);
    } finally {
      await faulty.app.close();
    }
  });

  it("answers an upgrade with a generic 500 when authentication throws", async () => {
    const alice = await register("Alice");
    const faulty = await buildFaultyApp(
      alice,
      {},
      { authenticateSession: () => Promise.reject(new Error("session store unreachable")) },
    );

    try {
      await expect(faulty.connect()).rejects.toThrow("500");

      // Injected rather than upgraded, because only a real response exposes the
      // body: the sibling auth plugin's error handler does not cover this
      // route, so an uncaught throw would answer with the internal message.
      const response = await faulty.app.inject({
        method: "GET",
        url: WS_ROUTE,
        headers: {
          origin: ALLOWED_ORIGIN,
          cookie: alice.cookie,
          connection: "upgrade",
          upgrade: "websocket",
        },
      });

      expect(response.statusCode).toBe(500);
      expect(response.json()).toEqual({ code: "internal_error" });
      expect(response.body).not.toContain("session store unreachable");
    } finally {
      await faulty.app.close();
    }
  });
});

describe("abuse controls", () => {
  it("refuses an upgrade past the per-user connection cap", async () => {
    const limited = await buildLimitedApp({ connections: { maxPerUser: 1, maxPerAddress: 64 } });
    const account = await register("cap_one");

    try {
      expect(await limited.attempt(account)).toBe("connected");
      expect(await limited.attempt(account)).toBe(429);
    } finally {
      await limited.app.close();
    }
  });

  it("does not overshoot the cap when upgrades arrive together", async () => {
    const limited = await buildLimitedApp({ connections: { maxPerUser: 2, maxPerAddress: 64 } });
    const account = await register("cap_race");

    try {
      const results = await Promise.all(Array.from({ length: 6 }, () => limited.attempt(account)));

      expect(results.filter((result) => result === "connected")).toHaveLength(2);
      expect(results.filter((result) => result === 429)).toHaveLength(4);
    } finally {
      await limited.app.close();
    }
  });

  it("gives a connection slot back when the socket closes", async () => {
    const limited = await buildLimitedApp({ connections: { maxPerUser: 1, maxPerAddress: 64 } });
    const account = await register("cap_release");

    try {
      const first = await limited.connect(account);
      await readOpeningState(first, account.user);
      expect(await limited.attempt(account)).toBe(429);

      first.close();
      await settle();

      expect(await limited.attempt(account)).toBe("connected");
    } finally {
      await limited.app.close();
    }
  });

  it("caps one address across different accounts", async () => {
    const limited = await buildLimitedApp({ connections: { maxPerUser: 8, maxPerAddress: 1 } });
    const [one, two] = await Promise.all([register("addr_one"), register("addr_two")]);

    try {
      expect(await limited.attempt(one)).toBe("connected");
      expect(await limited.attempt(two)).toBe(429);
    } finally {
      await limited.app.close();
    }
  });

  it("rejects commands past the budget and accepts them again once it refills", async () => {
    const clock = createFakeClock();
    const limited = await buildLimitedApp(
      { userCommands: { capacity: 2, refillPerSecond: 1 } },
      { clock },
    );
    const account = await register("budget_user");

    try {
      const client = await limited.connect(account);
      await readOpeningState(client, account.user);

      for (let spent = 0; spent < 2; spent += 1) {
        send(client, { type: "lobby.cancel", requestId: randomUUID(), gameId: randomUUID() });
        expect(await client.next()).toMatchObject({ code: "game_not_found" });
      }

      const throttledId = randomUUID();
      send(client, { type: "lobby.cancel", requestId: throttledId, gameId: randomUUID() });
      expect(await client.next()).toMatchObject({
        type: "command.rejected",
        requestId: throttledId,
        code: "rate_limited",
      });

      clock.advance(1_000);

      send(client, { type: "lobby.cancel", requestId: randomUUID(), gameId: randomUUID() });
      expect(await client.next()).toMatchObject({ code: "game_not_found" });
    } finally {
      await limited.app.close();
    }
  });

  it("charges a malformed frame against the budget, so garbage is not cheaper", async () => {
    const limited = await buildLimitedApp({ userCommands: { capacity: 1, refillPerSecond: 1 } });
    const account = await register("budget_garbage");

    try {
      const client = await limited.connect(account);
      await readOpeningState(client, account.user);

      client.socket.send("not json at all");
      expect(await client.next()).toMatchObject({ code: "invalid_message" });

      send(client, { type: "lobby.cancel", requestId: randomUUID(), gameId: randomUUID() });
      expect(await client.next()).toMatchObject({ code: "rate_limited" });
    } finally {
      await limited.app.close();
    }
  });

  it("closes a socket that outruns its pending-command bound", async () => {
    const limited = await buildLimitedApp({ maxPendingCommands: 1 });
    const account = await register("queue_bound");

    try {
      const client = await limited.connect(account);
      await readOpeningState(client, account.user);

      send(client, { type: "lobby.cancel", requestId: randomUUID(), gameId: randomUUID() });
      send(client, { type: "lobby.cancel", requestId: randomUUID(), gameId: randomUUID() });

      expect(await client.closed()).toEqual({ code: 1013 });
    } finally {
      await limited.app.close();
    }
  });

  it("opens a casual 5×5 lobby and refuses a rated one", async () => {
    const account = await register("small_board");
    const client = await connect(account);
    await readOpeningState(client, account.user);
    const fiveByFive = { boardSize: 5, handicapHalfPoints: 16 };

    const ratedId = randomUUID();
    send(client, {
      type: "lobby.create",
      requestId: ratedId,
      rated: true,
      creatorSeat: PLAYER_ONE,
      timeControl: { kind: "timed", initialMs: 300_000, incrementMs: 3_000 },
      variant: fiveByFive,
    });
    expect(await client.next()).toMatchObject({
      type: "command.rejected",
      requestId: ratedId,
      code: "invalid_message",
    });

    send(client, {
      type: "lobby.create",
      requestId: randomUUID(),
      rated: false,
      creatorSeat: PLAYER_ONE,
      timeControl: { kind: "untimed", initialMs: null, incrementMs: null },
      variant: fiveByFive,
    });
    expect(await client.next()).toMatchObject({ type: "command.accepted" });
    const created = await expectGameSnapshot(client);
    expect(created.variant).toEqual(fiveByFive);
    expect(created.board).toHaveLength(25);
    expect(await expectLobbySnapshot(client)).toEqual([
      expect.objectContaining({ id: created.id, variant: fiveByFive }),
    ]);
  });

  it("refuses a second waiting lobby from the same player", async () => {
    const account = await register("one_lobby");
    const client = await connect(account);
    await readOpeningState(client, account.user);

    send(client, {
      type: "lobby.create",
      requestId: randomUUID(),
      rated: false,
      creatorSeat: PLAYER_ONE,
      timeControl: { kind: "untimed", initialMs: null, incrementMs: null },
      variant: STANDARD_VARIANT,
    });
    expect(await client.next()).toMatchObject({ type: "command.accepted" });
    await expectGameSnapshot(client);
    await expectLobbySnapshot(client);

    const secondId = randomUUID();
    send(client, {
      type: "lobby.create",
      requestId: secondId,
      rated: false,
      creatorSeat: PLAYER_ONE,
      timeControl: { kind: "untimed", initialMs: null, incrementMs: null },
      variant: STANDARD_VARIANT,
    });

    expect(await client.next()).toMatchObject({
      type: "command.rejected",
      requestId: secondId,
      code: "lobby_already_open",
    });
  });

  it("lets exactly one of two simultaneous creates through", async () => {
    const account = await register("one_lobby_race");
    const [first, second] = await Promise.all([connect(account), connect(account)]);
    await Promise.all([
      readOpeningState(first, account.user),
      readOpeningState(second, account.user),
    ]);

    send(first, {
      type: "lobby.create",
      requestId: randomUUID(),
      rated: false,
      creatorSeat: PLAYER_ONE,
      timeControl: { kind: "untimed", initialMs: null, incrementMs: null },
      variant: STANDARD_VARIANT,
    });
    send(second, {
      type: "lobby.create",
      requestId: randomUUID(),
      rated: false,
      creatorSeat: PLAYER_ONE,
      timeControl: { kind: "untimed", initialMs: null, incrementMs: null },
      variant: STANDARD_VARIANT,
    });

    const outcomes = await Promise.all([
      collectCommandOutcome(first),
      collectCommandOutcome(second),
    ]);

    expect(outcomes.filter((outcome) => outcome === "accepted")).toHaveLength(1);
    expect(outcomes.filter((outcome) => outcome === "lobby_already_open")).toHaveLength(1);
  });
});

async function collectCommandOutcome(client: Client): Promise<string> {
  for (;;) {
    const message = await client.next();

    if (message.type === "command.accepted") {
      return "accepted";
    }
    if (message.type === "command.rejected") {
      return message.code;
    }
  }
}

/** Builds an isolated app with test-specific limits. */
async function buildLimitedApp(
  overrides: Partial<WebSocketLimitsConfig>,
  seams: WebSocketLimitsSeams = {},
): Promise<{
  readonly app: FastifyInstance;
  connect: (account: Account) => Promise<Client>;
  attempt: (account: Account) => Promise<number | "connected">;
}> {
  const limitedApp = buildApp();
  const limitedHub = createConnectionHub();

  await registerWebSocket(limitedApp, {
    ...authConfig,
    allowedOrigins: [ALLOWED_ORIGIN],
    authService,
    gameService: realGameService,
    hub: limitedHub,
    playerStatusService: createPlayerStatusService(createPlayerRepository(database.db), limitedHub),
    limits: createWebSocketLimits(testLimitsConfig(overrides), seams),
  });

  await limitedApp.ready();

  return {
    app: limitedApp,
    connect: (account) => connect(account, ALLOWED_ORIGIN, limitedApp),

    /** `injectWS` exposes a refused upgrade's status only in its thrown message. */
    async attempt(account) {
      try {
        await connect(account, ALLOWED_ORIGIN, limitedApp);
        return "connected";
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        const status = /\b(\d{3})\b/u.exec(message)?.at(1);

        if (status === undefined) {
          throw error;
        }

        return Number(status);
      }
    },
  };
}

/**
 * A second app wired to the same database, with chosen service methods made to
 * fail, for pinning what happens when something unexpected goes wrong.
 */
async function buildFaultyApp(
  account: Account,
  gameOverrides: Partial<GameService>,
  authOverrides: Partial<AuthService> = {},
): Promise<{ readonly app: FastifyInstance; connect: () => Promise<Client> }> {
  const faultyApp = buildApp();
  const faultyHub = createConnectionHub();

  await registerWebSocket(faultyApp, {
    ...authConfig,
    allowedOrigins: [ALLOWED_ORIGIN],
    authService: { ...authService, ...authOverrides },
    gameService: { ...realGameService, ...gameOverrides },
    hub: faultyHub,
    playerStatusService: createPlayerStatusService(createPlayerRepository(database.db), faultyHub),
    limits: testLimits(),
  });

  await faultyApp.ready();

  return { app: faultyApp, connect: () => connect(account, ALLOWED_ORIGIN, faultyApp) };
}

/** Drives a create/join exchange and returns the resulting active game. */
async function startGameThrough(
  ownerClient: Client,
  joinerClient: Client,
  owner: Account,
  joiner: Account,
  options: {
    readonly rated?: boolean;
    readonly timeControl?:
      | { readonly kind: "untimed"; readonly initialMs: null; readonly incrementMs: null }
      | { readonly kind: "timed"; readonly initialMs: number; readonly incrementMs: number };
  } = {},
): Promise<GameSnapshot> {
  send(ownerClient, {
    type: "lobby.create",
    requestId: randomUUID(),
    rated: options.rated ?? false,
    creatorSeat: PLAYER_ONE,
    timeControl: options.timeControl ?? { kind: "untimed", initialMs: null, incrementMs: null },
    variant: STANDARD_VARIANT,
  });
  await ownerClient.next();
  const created = await expectGameSnapshot(ownerClient);
  await expectLobbySnapshot(ownerClient);
  await expectLobbySnapshot(joinerClient);

  send(joinerClient, { type: "lobby.join", requestId: randomUUID(), gameId: created.id });
  await joinerClient.next();
  const joined = await expectGameSnapshot(joinerClient);
  await expectGameSnapshot(ownerClient);
  await expectLobbySnapshot(joinerClient);
  await expectLobbySnapshot(ownerClient);

  expect(joined.players.playerOne.id).toBe(owner.user.id);
  expect(joined.players.playerTwo?.id).toBe(joiner.user.id);
  if (joined.status !== "ready_check") {
    throw new Error(`expected ready_check, got ${joined.status}`);
  }
  const readyCheckGeneration = joined.readyCheck.generation;

  send(ownerClient, {
    type: "game.ready",
    requestId: randomUUID(),
    gameId: created.id,
    readyCheckGeneration,
  });
  await ownerClient.next();
  await expectGameSnapshot(ownerClient);
  await expectGameSnapshot(joinerClient);

  send(joinerClient, {
    type: "game.ready",
    requestId: randomUUID(),
    gameId: created.id,
    readyCheckGeneration,
  });
  await joinerClient.next();
  const started = await expectGameSnapshot(joinerClient);
  await expectGameSnapshot(ownerClient);

  return started;
}
