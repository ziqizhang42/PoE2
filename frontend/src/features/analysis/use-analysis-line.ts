import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useNavigationType } from "react-router";

import type { Square } from "@poe2/rules";

import { useClock, useMotionPreference } from "../../runtime/context.ts";
import {
  analysisLine,
  followAnalysisLine,
  playAnalysisMove,
  redoAnalysisMove,
  resetAnalysisLine,
  seekAnalysisPly,
  undoAnalysisMove,
  type AnalysisLine,
} from "./analysis-line.ts";
import { analysisPath, readAnalysisUrl } from "./analysis-url.ts";

export interface AnalysisLineControl {
  readonly line: AnalysisLine;
  readonly urlError: string | null;
  readonly play: (square: Square) => void;
  readonly undo: () => void;
  readonly redo: () => void;
  readonly seek: (ply: number) => void;
  readonly reset: () => void;
  /** Plays `moves` through index `through`, a move at a time; the rest stay as redo. */
  readonly followLine: (moves: readonly Square[], through: number) => void;
  /** True while a followed line is still being played out. */
  readonly following: boolean;
}

/** Time between the moves of a followed line: quick, but each one is seen. */
export const LINE_STEP_MS = 180;

const ANALYSIS_NAVIGATION_SOURCE = "analysisLineSource";

function isInternalAnalysisNavigation(state: unknown, source: string): boolean {
  if (typeof state !== "object" || state === null) return false;

  return (state as Record<string, unknown>)[ANALYSIS_NAVIGATION_SOURCE] === source;
}

/** Owns the editable line while keeping its current position shareable in the address bar. */
export function useAnalysisLine(): AnalysisLineControl {
  const location = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const clock = useClock();
  const motion = useMotionPreference();
  // Moves of a followed line still to be played out. Any other action stops it.
  const [steps, setSteps] = useState(0);
  const [initial] = useState(() => readAnalysisUrl(location.search));
  const handledSearch = useRef(location.search);
  const [navigationSource] = useState(() => crypto.randomUUID());
  const [line, setLine] = useState<AnalysisLine>(() =>
    analysisLine(initial.ok ? initial.moves : []),
  );
  const [urlError, setUrlError] = useState<string | null>(() =>
    initial.ok ? null : initial.message,
  );

  // Handle links to another analysis position while this route remains mounted.
  useEffect(() => {
    // Router location updates may be delivered after a newer scrub has already
    // committed. Those replacements only mirror the in-memory line into the URL;
    // replaying one would turn an older prefix into the new end of the line.
    if (
      navigationType === "REPLACE" &&
      isInternalAnalysisNavigation(location.state, navigationSource)
    ) {
      return;
    }

    if (handledSearch.current === location.search) {
      return;
    }

    handledSearch.current = location.search;
    const decoded = readAnalysisUrl(location.search);
    setSteps(0);
    setLine(analysisLine(decoded.ok ? decoded.moves : []));
    setUrlError(decoded.ok ? null : decoded.message);
  }, [location.search, location.state, navigationSource, navigationType]);

  const commit = useCallback(
    (next: AnalysisLine) => {
      const target = analysisPath(next.game.moves);
      const queryStart = target.indexOf("?");
      handledSearch.current = queryStart === -1 ? "" : target.slice(queryStart);
      setLine(next);
      setUrlError(null);
      void navigate(target, {
        replace: true,
        state: { [ANALYSIS_NAVIGATION_SOURCE]: navigationSource },
      });
    },
    [navigate, navigationSource],
  );

  // Each step re-runs this with the line it produced, so a step always redoes
  // from the current position. Cleanup cancels a pending step on any change.
  useEffect(() => {
    if (steps <= 0) {
      return undefined;
    }
    return clock.schedule(() => {
      commit(redoAnalysisMove(line));
      setSteps((remaining) => remaining - 1);
    }, LINE_STEP_MS);
  }, [clock, commit, line, steps]);

  const play = useCallback(
    (square: Square) => {
      setSteps(0);
      commit(playAnalysisMove(line, square));
    },
    [commit, line],
  );

  const undo = useCallback(() => {
    setSteps(0);
    commit(undoAnalysisMove(line));
  }, [commit, line]);

  const redo = useCallback(() => {
    setSteps(0);
    commit(redoAnalysisMove(line));
  }, [commit, line]);

  const seek = useCallback(
    (ply: number) => {
      setSteps(0);
      commit(seekAnalysisPly(line, ply));
    },
    [commit, line],
  );

  const reset = useCallback(() => {
    setSteps(0);
    commit(resetAnalysisLine(line));
  }, [commit, line]);

  const followLine = useCallback(
    (moves: readonly Square[], through: number) => {
      const followed = followAnalysisLine(line, moves);
      if (followed === line) {
        return;
      }
      const count = Math.min(Math.max(Math.trunc(through) + 1, 1), moves.length);
      if (motion.prefersReducedMotion()) {
        setSteps(0);
        commit(seekAnalysisPly(followed, line.game.moves.length + count));
        return;
      }
      // The first move lands at once, so the click is answered immediately.
      commit(redoAnalysisMove(followed));
      setSteps(count - 1);
    },
    [commit, line, motion],
  );

  return {
    line,
    urlError,
    play,
    undo,
    redo,
    seek,
    reset,
    followLine,
    following: steps > 0,
  };
}
