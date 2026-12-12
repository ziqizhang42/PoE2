/** Distinguishes definite rejection from an unknown post-send transport outcome. */

import type { LiveCommandFailure, LiveCommandResult } from "../live/client.ts";

export type FailedCommand = Extract<LiveCommandResult, { ok: false }>;

export type FailureScope = "lobby" | "game";

const WITNESS: Record<FailureScope, string> = {
  lobby: "Check the list to see whether it went through.",
  game: "Check the board to see whether it went through.",
};

export const UNEXPECTED_FAILURE = "Something went wrong, and it may or may not have gone through.";

export function describeTransportFailure(
  failure: LiveCommandFailure,
  scope: FailureScope,
): string | null {
  switch (failure) {
    case "not_connected":
      return "Not connected, so nothing was sent.";
    case "connection_lost":
      return `The connection dropped before the server replied. ${WITNESS[scope]}`;
    case "timed_out":
      return `The server didn't reply in time. ${WITNESS[scope]}`;
    case "rejected":
      return null;
  }
}
