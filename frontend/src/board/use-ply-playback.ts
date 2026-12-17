/** Shared single-timer playback for demonstrations and finished-game replays. */

import { useCallback, useEffect, useMemo, useState } from "react";

import type { Square, Variant } from "@poe2/rules";

import { useClock, useMotionPreference } from "../runtime/context.ts";
import {
  finalPly as lastPlyOf,
  frameAt,
  replayScript,
  type ReplayFrame,
  type ReplayScript,
} from "./replay-script.ts";

export const PLY_INTERVAL_MS = 220;

export interface PlyPlaybackOptions {
  readonly moves: readonly Square[];
  readonly variant: Variant;
  readonly start: "beginning" | "end";
  readonly autoplay: boolean;
  readonly intervalMs?: number;
}

export interface PlyPlayback {
  readonly script: ReplayScript;
  readonly frame: ReplayFrame;
  readonly ply: number;
  readonly finalPly: number;
  readonly playing: boolean;
  readonly finished: boolean;
  readonly play: () => void;
  readonly pause: () => void;
  readonly replay: () => void;
  readonly seek: (ply: number) => void;
}

export function usePlyPlayback(options: PlyPlaybackOptions): PlyPlayback {
  const clock = useClock();
  const motion = useMotionPreference();

  const script = useMemo(
    () => replayScript(options.moves, options.variant),
    [options.moves, options.variant],
  );
  const last = lastPlyOf(script);

  // Do not restart playback if the media query changes mid-visit.
  const [reducedMotion] = useState(() => motion.prefersReducedMotion());
  const opensAtEnd = options.start === "end" || reducedMotion;

  const [ply, setPly] = useState(() => (opensAtEnd ? last : 0));
  const [playing, setPlaying] = useState(
    () => options.autoplay && !reducedMotion && !opensAtEnd && last > 0,
  );

  // The tick that reaches the end also stops playback, so nothing has to
  // correct `playing` after a render. Any ply change reschedules, so `ply` is
  // current when the timer fires. Cleanup leaves no timer after pause,
  // completion, or unmount.
  useEffect(() => {
    if (!playing || ply >= last) {
      return;
    }

    return clock.schedule(() => {
      const next = ply + 1;
      setPly(next);
      if (next >= last) {
        setPlaying(false);
      }
    }, options.intervalMs ?? PLY_INTERVAL_MS);
  }, [clock, playing, ply, last, options.intervalMs]);

  const play = useCallback(() => {
    setPly((current) => (current >= last ? 0 : current));
    setPlaying(last > 0);
  }, [last]);

  const pause = useCallback(() => {
    setPlaying(false);
  }, []);

  const replay = useCallback(() => {
    setPly(0);
    setPlaying(last > 0);
  }, [last]);

  const seek = useCallback(
    (target: number) => {
      setPlaying(false);
      setPly(Math.min(Math.max(Math.trunc(target), 0), last));
    },
    [last],
  );

  return {
    script,
    frame: frameAt(script, ply),
    ply,
    finalPly: last,
    // Also false if the moves shrink to or below the current ply mid-play.
    playing: playing && ply < last,
    finished: ply === last,
    play,
    pause,
    replay,
    seek,
  };
}
