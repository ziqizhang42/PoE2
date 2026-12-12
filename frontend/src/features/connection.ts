import type { LiveStatus } from "../live/store.ts";
import type { StatusTone } from "../ui/status-tone.ts";

export interface ConnectionDescription {
  readonly tone: StatusTone;
  readonly title: string;
  /** What to do about it, when there is something to do. */
  readonly detail: string | null;
  /** Commands are only worth offering once the server has answered. */
  readonly canCommand: boolean;
}

export function describeConnection(
  status: LiveStatus,
  reconnectAttempts: number,
): ConnectionDescription {
  switch (status) {
    case "idle":
    case "connecting":
      return { tone: "wait", title: "Connecting…", detail: null, canCommand: false };

    case "ready":
      return { tone: "info", title: "Connected", detail: null, canCommand: true };

    case "reconnecting":
      return {
        tone: "alarm",
        title: "Reconnecting…",
        detail: `Attempt ${reconnectAttempts}.`,
        canCommand: false,
      };

    case "disconnected":
      return {
        tone: "alarm",
        title: "Disconnected",
        detail: "Reload the page to reconnect.",
        canCommand: false,
      };

    case "unauthenticated":
      return {
        tone: "alarm",
        title: "Signed out",
        detail: "Sign in again to keep playing.",
        canCommand: false,
      };
  }
}
