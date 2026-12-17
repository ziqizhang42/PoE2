import { STANDARD_VARIANT } from "@poe2/rules";

import { usePlyPlayback, type PlyPlayback } from "../../board/use-ply-playback.ts";
import { DEMO_MOVES } from "./demo-record.ts";

// Leave time to read the scoring caption between moves.
export const PLY_INTERVAL_MS = 1400;

export type DemoPlayback = PlyPlayback;

/** Autoplays the demo unless reduced motion requests a static final frame. */
export function useDemoPlayback(): DemoPlayback {
  return usePlyPlayback({
    moves: DEMO_MOVES,
    variant: STANDARD_VARIANT,
    start: "beginning",
    autoplay: true,
    intervalMs: PLY_INTERVAL_MS,
  });
}
