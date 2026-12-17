import { STANDARD_VARIANT } from "@poe2/rules";

import { PLY_INTERVAL_MS, usePlyPlayback, type PlyPlayback } from "../../board/use-ply-playback.ts";
import { DEMO_MOVES } from "./demo-record.ts";

export { PLY_INTERVAL_MS };

// Leave time to read the scoring caption between moves at normal speed.
const NORMAL_INTERVAL_MS = 1400;

export type DemoPlayback = PlyPlayback;

/** Autoplays the demo unless reduced motion requests a static final frame. */
export function useDemoPlayback(fast = true): DemoPlayback {
  return usePlyPlayback({
    moves: DEMO_MOVES,
    variant: STANDARD_VARIANT,
    start: "beginning",
    autoplay: true,
    intervalMs: fast ? PLY_INTERVAL_MS : NORMAL_INTERVAL_MS,
  });
}
