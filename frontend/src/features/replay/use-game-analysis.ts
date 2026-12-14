import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { Search } from "@poe2/engine-wasm";
import { BOARD_SIZE, type Square, type Variant } from "@poe2/rules";

import {
  browserEngineClient,
  type AnalysisEngineClient,
  type EngineSearchHandle,
} from "../analysis/browser-engine-client.ts";
import {
  encodeEngineMoves,
  engineAnalysisError,
  engineAnalysisReport,
  engineAnalysisRequest,
  invalidEngineResponse,
} from "../analysis/engine-analysis-adapter.ts";
import {
  cacheEngineAnalysisProgress,
  cacheEngineAnalysisResult,
  readCachedEngineAnalysis,
} from "../analysis/engine-analysis-cache.ts";
import type { EngineAnalysisReport } from "../analysis/engine-analysis.ts";
import { engineIdentity, type PositionAnalysisSettings } from "../analysis/analysis-settings.ts";
import {
  nodesPerSecondSince,
  rateOrigin,
  type RateOrigin,
} from "../analysis/engine-search-rate.ts";
import { useSearchMotion } from "../analysis/use-search-motion.ts";
import type { SearchSpan } from "../analysis/search-motion.ts";
import {
  completedPositionCount,
  type GameAnalysisActivity,
  type GameAnalysisController,
  type GameAnalysisPoint,
  type GameAnalysisPoints,
  type GameAnalysisState,
} from "./game-analysis.ts";

interface ActiveGameAnalysis {
  readonly activity: GameAnalysisActivity;
  handle: EngineSearchHandle | null;
  /** Its search's id for the progress bar; a whole game's searches share one. */
  readonly motionId: number;
}

export interface GameAnalysisInput {
  readonly variant: Variant;
  /**
   * The search the engine is set up with. Another search starts the game's
   * analysis again, because its values do not compare with the last one's.
   */
  readonly search?: Search;
  /** The search's net, which the engine is set up with too: another starts it again as well. */
  readonly net?: string;
  readonly moves: readonly Square[];
  /** Exact terminal margin for a full board; null for resignation or timeout. */
  readonly terminalEvaluationHalfPoints: number | null;
}

/** Runs selected-position and sequential whole-game searches through the shared engine. */
export function useGameAnalysis(
  input: GameAnalysisInput,
  client: AnalysisEngineClient = browserEngineClient,
): GameAnalysisController {
  const { boardSize, handicapHalfPoints } = input.variant;
  const variant = useMemo(
    () => ({ boardSize, handicapHalfPoints }),
    [boardSize, handicapHalfPoints],
  );
  const encodedMoves = useMemo(() => encodeEngineMoves(input.moves), [input.moves]);
  const positionKey = `${String(boardSize)}/${String(handicapHalfPoints)}|${engineIdentity(input)}|${encodedMoves.join(",")}|${String(input.terminalEvaluationHalfPoints)}`;
  const initialPoints = useMemo(
    () => gameAnalysisPoints(encodedMoves.length, input.terminalEvaluationHalfPoints),
    [encodedMoves.length, input.terminalEvaluationHalfPoints],
  );
  const currentPositionKey = useRef(positionKey);
  const [state, setState] = useState<GameAnalysisState>({ status: "idle", points: initialPoints });
  const stateRef = useRef(state);
  const activeRef = useRef<ActiveGameAnalysis | null>(null);

  const publish = useCallback((next: GameAnalysisState) => {
    stateRef.current = next;
    setState(next);
  }, []);
  const { motion, begin, started, reported, ended, clear } = useSearchMotion();

  useEffect(() => {
    if (currentPositionKey.current === positionKey) {
      return;
    }
    currentPositionKey.current = positionKey;
    activeRef.current?.handle?.cancel();
    activeRef.current = null;
    publish({ status: "idle", points: initialPoints });
    clear();
  }, [clear, initialPoints, positionKey, publish]);

  useEffect(
    () => () => {
      activeRef.current?.handle?.cancel();
      activeRef.current = null;
    },
    [],
  );

  const startSearch = useCallback(
    (
      active: ActiveGameAnalysis,
      ply: number,
      settings: PositionAnalysisSettings,
      previous: EngineAnalysisReport | null,
      onSuccess: (report: EngineAnalysisReport) => void,
    ) => {
      const searchMoves = encodedMoves.slice(0, ply);
      const isCurrent = () => activeRef.current === active;
      let rateFrom: RateOrigin | null = null;
      const fail = (message: string) => {
        if (!isCurrent()) {
          return;
        }
        const points = stateRef.current.points;
        activeRef.current = null;
        publish({ status: "error", points, message });
        ended(active.motionId, "stopped");
      };
      const convert = (success: Parameters<typeof engineAnalysisReport>[0]) => {
        try {
          return engineAnalysisReport(success, variant.boardSize);
        } catch (error) {
          active.handle?.cancel();
          fail(invalidEngineResponse(error));
          return null;
        }
      };

      active.handle = client.analyze(engineAnalysisRequest(variant, searchMoves, settings), {
        onStarted() {
          if (isCurrent()) {
            publish({
              status: "analyzing",
              points: stateRef.current.points,
              activity: active.activity,
              progress: previous === null ? null : { ply, report: previous },
              nodesPerSecond: null,
            });
            started(
              active.motionId,
              // The solved boards have no limit: they search until they know.
              variant.boardSize === BOARD_SIZE ? settings.limit : null,
              gameSpan(active.activity, stateRef.current.points),
            );
          }
        },
        onProgress(update, elapsedMs) {
          if (!isCurrent()) {
            return;
          }
          const report = convert(update);
          if (report !== null && isCurrent()) {
            cacheEngineAnalysisProgress(variant, searchMoves, settings, report);
            rateFrom ??= rateOrigin(update, elapsedMs);
            publish({
              status: "analyzing",
              points: stateRef.current.points,
              activity: active.activity,
              progress: { ply, report },
              nodesPerSecond: nodesPerSecondSince(rateFrom, update.nodes, elapsedMs),
            });
            reported(
              active.motionId,
              update.nodes,
              nodesPerSecondSince(rateFrom, update.nodes, elapsedMs),
            );
          }
        },
        onResult(response, elapsedMs) {
          if (!isCurrent()) {
            return;
          }
          active.handle = null;
          if (!response.ok) {
            fail(engineAnalysisError(response.error));
            return;
          }
          const report = convert(response);
          if (report !== null && isCurrent()) {
            // A whole game's bar runs on until its last position.
            if (active.activity.kind === "position") {
              ended(active.motionId, response.exact ? "solved" : "limit", elapsedMs);
            }
            onSuccess(cacheEngineAnalysisResult(variant, searchMoves, settings, report));
          }
        },
        onFailure: fail,
      });
    },
    [client, encodedMoves, ended, publish, reported, started, variant],
  );

  const analyzePosition = useCallback(
    (ply: number, settings: PositionAnalysisSettings) => {
      if (!Number.isInteger(ply) || ply < 0 || ply > encodedMoves.length) {
        publish({
          status: "error",
          points: stateRef.current.points,
          message: "The selected replay position is outside this game.",
        });
        return;
      }

      activeRef.current?.handle?.cancel();
      activeRef.current = null;
      if (stateRef.current.points[ply]?.kind === "terminal") {
        publish({ status: "ready", points: stateRef.current.points });
        clear();
        return;
      }

      const cached = readCachedEngineAnalysis(variant, encodedMoves.slice(0, ply), settings);
      if (cached?.satisfiesRequest === true) {
        const points = replacePoint(stateRef.current.points, {
          kind: "search",
          ply,
          report: cached.report,
        });
        publish({ status: "ready", points });
        clear();
        return;
      }

      const activity: GameAnalysisActivity = { kind: "position", ply };
      const active: ActiveGameAnalysis = { activity, handle: null, motionId: begin() };
      activeRef.current = active;
      publish({ status: "loading", points: stateRef.current.points, activity });
      startSearch(active, ply, settings, cached?.report ?? null, (report) => {
        const points = replacePoint(stateRef.current.points, {
          kind: "search",
          ply,
          report,
        });
        activeRef.current = null;
        publish({ status: "ready", points });
      });
    },
    [begin, clear, encodedMoves, publish, startSearch, variant],
  );

  const analyzeGame = useCallback(
    (settings: PositionAnalysisSettings) => {
      activeRef.current?.handle?.cancel();
      const activity: GameAnalysisActivity = {
        kind: "game",
        totalPositions: encodedMoves.length + 1,
      };
      const missing = nextMissingPly(stateRef.current.points) !== null;
      const active: ActiveGameAnalysis = {
        activity,
        handle: null,
        motionId: missing ? begin(gameSpan(activity, stateRef.current.points)) : 0,
      };
      activeRef.current = active;

      const searchNext = () => {
        if (activeRef.current !== active) {
          return;
        }
        const ply = nextMissingPly(stateRef.current.points);
        if (ply === null) {
          const points = stateRef.current.points;
          activeRef.current = null;
          publish({ status: "ready", points });
          ended(active.motionId, "limit");
          return;
        }

        const cached = readCachedEngineAnalysis(variant, encodedMoves.slice(0, ply), settings);
        if (cached?.satisfiesRequest === true) {
          const points = replacePoint(stateRef.current.points, {
            kind: "search",
            ply,
            report: cached.report,
          });
          publish({
            status: "analyzing",
            points,
            activity,
            progress: null,
            nodesPerSecond: null,
          });
          searchNext();
          return;
        }

        startSearch(active, ply, settings, cached?.report ?? null, (report) => {
          const points = replacePoint(stateRef.current.points, {
            kind: "search",
            ply,
            report,
          });
          publish({
            status: "analyzing",
            points,
            activity,
            progress: null,
            nodesPerSecond: null,
          });
          searchNext();
        });
      };

      if (!missing) {
        activeRef.current = null;
        publish({ status: "ready", points: stateRef.current.points });
        clear();
        return;
      }
      publish({ status: "loading", points: stateRef.current.points, activity });
      searchNext();
    },
    [begin, clear, encodedMoves, ended, publish, startSearch, variant],
  );

  const cancel = useCallback(() => {
    const active = activeRef.current;
    if (active === null) {
      return;
    }
    active.handle?.cancel();
    activeRef.current = null;
    const points = stateRef.current.points;
    publish({ status: points.some((point) => point !== null) ? "ready" : "idle", points });
    ended(active.motionId, "stopped");
  }, [ended, publish]);

  return { state, analyzePosition, analyzeGame, cancel, motion };
}

/** A whole game's searches share one bar, each a slice of it; one position's has it all. */
function gameSpan(
  activity: GameAnalysisActivity,
  points: GameAnalysisPoints,
): SearchSpan | undefined {
  return activity.kind === "game"
    ? { before: completedPositionCount(points), of: activity.totalPositions }
    : undefined;
}

function gameAnalysisPoints(
  moveCount: number,
  terminalEvaluationHalfPoints: number | null,
): GameAnalysisPoints {
  const points = Array.from<GameAnalysisPoint | null>({ length: moveCount + 1 }).fill(null);
  if (terminalEvaluationHalfPoints !== null) {
    points[moveCount] = {
      kind: "terminal",
      ply: moveCount,
      evaluationHalfPoints: terminalEvaluationHalfPoints,
    };
  }
  return points;
}

function replacePoint(points: GameAnalysisPoints, point: GameAnalysisPoint): GameAnalysisPoints {
  return points.map((current, ply) => (ply === point.ply ? point : current));
}

function nextMissingPly(points: GameAnalysisPoints): number | null {
  const ply = points.findIndex((point) => point === null);
  return ply === -1 ? null : ply;
}
