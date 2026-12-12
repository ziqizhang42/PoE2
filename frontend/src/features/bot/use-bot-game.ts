import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";

import { formatSquare, type Game, type Square } from "@poe2/rules";

import { useClock, useMotionPreference } from "../../runtime/context.ts";
import { botEngineClient, requestBotMove, type BotEngineClient } from "./bot-engine.ts";
import {
  botGamePosition,
  isBotTurn,
  isHumanTurn,
  playBotGameMove,
  resignBotGame,
  settleBotGame,
  type BotGame,
} from "./bot-game.ts";
import { botGameStore, type BotGameStore } from "./bot-game-storage.ts";

/**
 * The bot's reply never lands sooner than this after your move, so you see
 * your piece go down before its answer does.
 */
export const MIN_BOT_REPLY_MS = 400;

const CLOCK_TICK_MS = 250;
const REDUCED_MOTION_TICK_MS = 1_000;

export interface BotGameControl {
  /** The game as it stands now, lost on time if your clock has run out; null if none is kept. */
  readonly game: BotGame | null;
  readonly position: Game | null;
  /** Wall time the page last read, for your clock. */
  readonly now: number;
  /** Whether the engine is choosing the bot's move. */
  readonly thinking: boolean;
  /** Why the bot could not move, until `retry`. */
  readonly failure: string | null;
  readonly play: (square: Square) => void;
  readonly resign: () => void;
  readonly retry: () => void;
}

interface Failure {
  readonly gameId: string;
  readonly ply: number;
  readonly message: string;
}

export function useBotGame(
  gameId: string,
  {
    store = botGameStore,
    engine = botEngineClient,
  }: {
    readonly store?: BotGameStore;
    readonly engine?: BotEngineClient;
  } = {},
): BotGameControl {
  const clock = useClock();
  const reducedMotion = useMotionPreference().prefersReducedMotion();
  const stored = useSyncExternalStore(store.subscribe, () => store.game(gameId));
  const [now, setNow] = useState(() => clock.wallNow());
  const [failure, setFailure] = useState<Failure | null>(null);
  const [attempt, setAttempt] = useState(0);

  const game = useMemo(() => (stored === null ? null : settleBotGame(stored, now)), [stored, now]);
  const position = useMemo(() => (stored === null ? null : botGamePosition(stored)), [stored]);

  const ply = stored?.moves.length ?? 0;
  const yourTimedTurn = stored !== null && stored.remainingMs !== null && isHumanTurn(stored);
  const botToMove = stored !== null && isBotTurn(stored);
  const failed = failure !== null && failure.gameId === gameId && failure.ply === ply;

  // Your clock runs on your turn, whether or not you are watching; once it is
  // spent, the game is saved as lost on time.
  useEffect(() => {
    if (!yourTimedTurn) {
      return undefined;
    }
    let cancel = (): void => {};
    const tick = (): void => {
      const at = clock.wallNow();
      setNow(at);
      const current = store.game(gameId);
      if (current !== null) {
        const settled = settleBotGame(current, at);
        if (settled !== current) {
          store.save(settled, current.moves.length);
          return;
        }
      }
      cancel = clock.schedule(tick, reducedMotion ? REDUCED_MOTION_TICK_MS : CLOCK_TICK_MS);
    };
    cancel = clock.schedule(tick, reducedMotion ? REDUCED_MOTION_TICK_MS : CLOCK_TICK_MS);
    return () => {
      cancel();
    };
  }, [clock, gameId, ply, reducedMotion, store, yourTimedTurn]);

  // On the bot's turn the engine chooses its move, from the position alone.
  useEffect(() => {
    if (!botToMove || failed) {
      return undefined;
    }
    const current = store.game(gameId);
    if (current === null || !isBotTurn(current)) {
      return undefined;
    }
    const fail = (message: string): void => {
      setFailure({ gameId, ply: current.moves.length, message });
    };
    let cancelReply = (): void => {};
    const search = requestBotMove(engine, current, {
      onMove(square) {
        const reply = (): void => {
          const latest = store.game(gameId);
          if (latest?.moves.length !== current.moves.length || !isBotTurn(latest)) {
            return;
          }
          const next = playBotGameMove(latest, square, clock.wallNow());
          if (next === null) {
            fail(`The engine chose ${formatSquare(square)}, which is not a legal move here.`);
            return;
          }
          store.save(next, current.moves.length);
        };
        const wait = current.turnStartedAt + MIN_BOT_REPLY_MS - clock.wallNow();
        if (wait > 0) {
          cancelReply = clock.schedule(reply, wait);
        } else {
          reply();
        }
      },
      onFailure: fail,
    });
    return () => {
      search.cancel();
      cancelReply();
    };
  }, [attempt, botToMove, clock, engine, failed, gameId, ply, store]);

  // The engine's memory is freed once the game is left; the next game starts another.
  useEffect(
    () => () => {
      engine.dispose();
    },
    [engine],
  );

  const play = useCallback(
    (square: Square) => {
      const current = store.game(gameId);
      if (current === null || !isHumanTurn(current)) {
        return;
      }
      const at = clock.wallNow();
      const next = playBotGameMove(current, square, at);
      if (next !== null) {
        store.save(next, current.moves.length);
      }
      setNow(at);
    },
    [clock, gameId, store],
  );

  const resign = useCallback(() => {
    const current = store.game(gameId);
    if (current === null || current.outcome !== null) {
      return;
    }
    store.save(resignBotGame(current, clock.wallNow()), current.moves.length);
  }, [clock, gameId, store]);

  const retry = useCallback(() => {
    setFailure(null);
    setAttempt((count) => count + 1);
  }, []);

  return {
    game,
    position,
    now,
    thinking: botToMove && !failed,
    failure: failed ? failure.message : null,
    play,
    resign,
    retry,
  };
}
