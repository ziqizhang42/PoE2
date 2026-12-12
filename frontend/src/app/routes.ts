export const HOME_PATH = "/";
export const SIGN_IN_PATH = "/signin";
export const ANALYSIS_PATH = "/analysis";
export const LOBBY_PATH = "/lobby";
export const GAME_ROUTE = "/game/:gameId";
export const REPLAY_ROUTE = "/replay/:gameId";
export const PLAYER_ROUTE = "/player/:username";
export const BOT_PATH = "/bot";
export const BOT_GAME_ROUTE = "/bot/:gameId";
export const BOT_REVIEW_ROUTE = "/bot/:gameId/review";

export function gamePath(gameId: string): string {
  return `/game/${encodeURIComponent(gameId)}`;
}

export function replayPath(gameId: string): string {
  return `/replay/${encodeURIComponent(gameId)}`;
}

export function botGamePath(gameId: string): string {
  return `/bot/${encodeURIComponent(gameId)}`;
}

export function botReviewPath(gameId: string): string {
  return `/bot/${encodeURIComponent(gameId)}/review`;
}

export function playerPath(username: string): string {
  return `/player/${encodeURIComponent(username)}`;
}

/** Accepts only same-origin absolute return paths, excluding protocol-relative URLs. */
export function returnPath(state: unknown): string {
  if (typeof state !== "object" || state === null || !("from" in state)) {
    return LOBBY_PATH;
  }

  const { from } = state as { from: unknown };

  if (typeof from !== "string" || !from.startsWith("/") || from.startsWith("//")) {
    return LOBBY_PATH;
  }

  return from;
}
