import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { Square, Variant } from "@poe2/rules";

import {
  browserEngineClient,
  type AnalysisEngineClient,
  type EngineSearchHandle,
} from "./browser-engine-client.ts";
import {
  encodeEngineMoves,
  engineAnalysisError,
  engineAnalysisReport,
  engineAnalysisRequest,
  invalidEngineResponse,
} from "./engine-analysis-adapter.ts";
import {
  cacheEngineAnalysisProgress,
  cacheEngineAnalysisResult,
  readCachedEngineAnalysis,
} from "./engine-analysis-cache.ts";
import {
  betterEngineReport,
  visibleEngineReport,
  type EngineAnalysisReport,
  type EngineAnalysisState,
} from "./engine-analysis.ts";
import type { PositionAnalysisSettings } from "./analysis-settings.ts";
import { nodesPerSecondSince, rateOrigin, type RateOrigin } from "./engine-search-rate.ts";

const IDLE_STATE: EngineAnalysisState = { status: "idle" };

interface ActiveAnalysis {
  handle: EngineSearchHandle | null;
  readonly previous: EngineAnalysisReport | null;
  retained: EngineAnalysisReport | null;
  /** Where its search's throughput is counted from, once it first reports. */
  rateFrom: RateOrigin | null;
}

export interface EngineAnalysisController {
  readonly state: EngineAnalysisState;
  /** The best known report on each prefix of the visible line, by ply. */
  readonly reports: readonly (EngineAnalysisReport | null)[];
  readonly analyze: (settings: PositionAnalysisSettings) => void;
  readonly cancel: () => void;
}

/** Runs standalone-board searches through the shared browser engine. */
export function useEngineAnalysis(
  { boardSize, handicapHalfPoints }: Variant,
  moves: readonly Square[],
  client: AnalysisEngineClient = browserEngineClient,
): EngineAnalysisController {
  const variant = useMemo(
    () => ({ boardSize, handicapHalfPoints }),
    [boardSize, handicapHalfPoints],
  );
  const variantKey = `${String(boardSize)}/${String(handicapHalfPoints)}|`;
  const encodedMoves = useMemo(() => encodeEngineMoves(moves), [moves]);
  const positionKey = variantKey + encodedMoves.join(",");
  const currentPositionKey = useRef(positionKey);
  const [state, setState] = useState<EngineAnalysisState>(IDLE_STATE);
  const stateRef = useRef(state);
  const activeRef = useRef<ActiveAnalysis | null>(null);
  // State, not a ref: render reads it to build `evaluations`.
  const [reportsByPosition, setReportsByPosition] = useState<
    ReadonlyMap<string, EngineAnalysisReport>
  >(() => new Map());

  const remember = useCallback((key: string, report: EngineAnalysisReport) => {
    setReportsByPosition((reports) => {
      const current = reports.get(key);
      const better = betterEngineReport(current, report);
      return better === current ? reports : new Map(reports).set(key, better);
    });
  }, []);

  const publish = useCallback((next: EngineAnalysisState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  useEffect(() => {
    if (currentPositionKey.current === positionKey) {
      return;
    }
    currentPositionKey.current = positionKey;
    activeRef.current?.handle?.cancel();
    activeRef.current = null;
    publish(IDLE_STATE);
  }, [positionKey, publish]);

  useEffect(
    () => () => {
      activeRef.current?.handle?.cancel();
      activeRef.current = null;
    },
    [],
  );

  const analyze = useCallback(
    (settings: PositionAnalysisSettings) => {
      activeRef.current?.handle?.cancel();
      activeRef.current = null;

      const cached = readCachedEngineAnalysis(variant, encodedMoves, settings);
      if (cached?.satisfiesRequest === true) {
        remember(positionKey, cached.report);
        publish({ status: "ready", report: cached.report });
        return;
      }

      const previous = cached?.report ?? visibleEngineReport(stateRef.current);
      if (previous !== null) {
        remember(positionKey, previous);
      }
      const active: ActiveAnalysis = { handle: null, previous, retained: previous, rateFrom: null };
      activeRef.current = active;
      publish({ status: "loading" });

      const isCurrent = () => activeRef.current === active;
      const fail = (message: string) => {
        if (!isCurrent()) {
          return;
        }
        const latest = active.retained;
        activeRef.current = null;
        publish({ status: "error", message, previous: latest });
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

      active.handle = client.analyze(engineAnalysisRequest(variant, encodedMoves, settings), {
        onStarted() {
          if (isCurrent()) {
            publish({ status: "analyzing", progress: null, previous, nodesPerSecond: null });
          }
        },
        onProgress(update, elapsedMs) {
          if (!isCurrent()) {
            return;
          }
          const progress = convert(update);
          if (progress !== null && isCurrent()) {
            const deepest = cacheEngineAnalysisProgress(variant, encodedMoves, settings, progress);
            active.retained = deepest;
            active.rateFrom ??= rateOrigin(update, elapsedMs);
            remember(positionKey, deepest);
            publish({
              status: "analyzing",
              progress,
              previous,
              nodesPerSecond: nodesPerSecondSince(active.rateFrom, update.nodes, elapsedMs),
            });
          }
        },
        onResult(response) {
          if (!isCurrent()) {
            return;
          }
          if (!response.ok) {
            fail(engineAnalysisError(response.error));
            return;
          }
          const report = convert(response);
          if (report !== null && isCurrent()) {
            const deepest = cacheEngineAnalysisResult(variant, encodedMoves, settings, report);
            remember(positionKey, deepest);
            activeRef.current = null;
            publish({ status: "ready", report: deepest });
          }
        },
        onFailure: fail,
      });
    },
    [client, encodedMoves, positionKey, publish, remember, variant],
  );

  const cancel = useCallback(() => {
    const active = activeRef.current;
    if (active === null) {
      return;
    }

    active.handle?.cancel();
    activeRef.current = null;
    publish(active.retained === null ? IDLE_STATE : { status: "ready", report: active.retained });
  }, [publish]);

  const reports = encodedMoves.map((_move, ply) => {
    const key = variantKey + encodedMoves.slice(0, ply).join(",");
    return reportsByPosition.get(key) ?? null;
  });
  reports.push(reportsByPosition.get(positionKey) ?? null);

  return { state, reports, analyze, cancel };
}
