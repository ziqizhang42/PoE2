import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { BOARD_SIZE, type Square, type Variant } from "@poe2/rules";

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
import { engineIdentity, type PositionAnalysisSettings } from "./analysis-settings.ts";
import { nodesPerSecondSince, rateOrigin, type RateOrigin } from "./engine-search-rate.ts";
import type { SearchMotion } from "./search-motion.ts";
import { useSearchMotion } from "./use-search-motion.ts";

const IDLE_STATE: EngineAnalysisState = { status: "idle" };

interface ActiveAnalysis {
  handle: EngineSearchHandle | null;
  readonly previous: EngineAnalysisReport | null;
  retained: EngineAnalysisReport | null;
  /** Where its search's throughput is counted from, once it first reports. */
  rateFrom: RateOrigin | null;
  /** Its search's latest throughput, while `retained` is that search's own report. */
  nodesPerSecond: number | null;
  /** Its search's id for the progress bar. */
  readonly motionId: number;
}

export interface EngineAnalysisController {
  readonly state: EngineAnalysisState;
  /** The best known report on each prefix of the visible line, by ply. */
  readonly reports: readonly (EngineAnalysisReport | null)[];
  readonly analyze: (settings: PositionAnalysisSettings) => void;
  readonly cancel: () => void;
  /** The search under way, or how the last one ended, for the progress bar. */
  readonly motion: SearchMotion | null;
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
  // Which engine the latest search asked for, by `engineIdentity`: only its
  // results are shown, since another engine's values do not compare with them.
  const [shownEngine, setShownEngine] = useState<string | null>(null);
  const shownEngineRef = useRef(shownEngine);
  // State, not a ref: render reads it to build `evaluations`. Keyed by the
  // engine as well as the position.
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
  const { motion, begin, started, reported, ended, clear } = useSearchMotion();

  useEffect(() => {
    if (currentPositionKey.current === positionKey) {
      return;
    }
    currentPositionKey.current = positionKey;
    activeRef.current?.handle?.cancel();
    activeRef.current = null;
    publish(IDLE_STATE);
    clear();
  }, [clear, positionKey, publish]);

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

      const engine = engineIdentity(settings);
      const sameEngine = shownEngineRef.current === engine;
      shownEngineRef.current = engine;
      setShownEngine(engine);
      const reportKey = `${engine}#${positionKey}`;

      const cached = readCachedEngineAnalysis(variant, encodedMoves, settings);
      if (cached?.satisfiesRequest === true) {
        remember(reportKey, cached.report);
        publish({ status: "ready", report: cached.report });
        clear();
        return;
      }

      // What another engine found is not this one's to show while it starts.
      const previous =
        cached?.report ?? (sameEngine ? visibleEngineReport(stateRef.current) : null);
      if (previous !== null) {
        remember(reportKey, previous);
      }
      const active: ActiveAnalysis = {
        handle: null,
        previous,
        retained: previous,
        rateFrom: null,
        nodesPerSecond: null,
        motionId: begin(),
      };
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

      active.handle = client.analyze(engineAnalysisRequest(variant, encodedMoves, settings), {
        onStarted() {
          if (isCurrent()) {
            publish({ status: "analyzing", progress: null, previous, nodesPerSecond: null });
            // The solved boards have no limit: they search until they know.
            started(active.motionId, variant.boardSize === BOARD_SIZE ? settings.limit : null);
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
            const nodesPerSecond = nodesPerSecondSince(active.rateFrom, update.nodes, elapsedMs);
            // A deeper report from an earlier search was not this one's.
            active.nodesPerSecond = deepest === progress ? nodesPerSecond : null;
            remember(reportKey, deepest);
            publish({ status: "analyzing", progress, previous, nodesPerSecond });
            reported(active.motionId, update.nodes, nodesPerSecond);
          }
        },
        onResult(response, elapsedMs) {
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
            remember(reportKey, deepest);
            activeRef.current = null;
            // The result counts every node searched, the last unfinished depth's too.
            const nodesPerSecond = nodesPerSecondSince(
              active.rateFrom ?? rateOrigin(response, elapsedMs),
              response.nodes,
              elapsedMs,
            );
            publish({
              status: "ready",
              report: deepest,
              ...(deepest === report && nodesPerSecond !== null ? { nodesPerSecond } : {}),
            });
            ended(active.motionId, response.exact ? "solved" : "limit", elapsedMs);
          }
        },
        onFailure: fail,
      });
    },
    [
      begin,
      clear,
      client,
      encodedMoves,
      ended,
      positionKey,
      publish,
      remember,
      reported,
      started,
      variant,
    ],
  );

  const cancel = useCallback(() => {
    const active = activeRef.current;
    if (active === null) {
      return;
    }

    active.handle?.cancel();
    activeRef.current = null;
    ended(active.motionId, "stopped");
    publish(
      active.retained === null
        ? IDLE_STATE
        : {
            status: "ready",
            report: active.retained,
            ...(active.nodesPerSecond === null ? {} : { nodesPerSecond: active.nodesPerSecond }),
          },
    );
  }, [ended, publish]);

  const reportAt = (key: string): EngineAnalysisReport | null =>
    shownEngine === null ? null : (reportsByPosition.get(`${shownEngine}#${key}`) ?? null);
  const reports = encodedMoves.map((_move, ply) =>
    reportAt(variantKey + encodedMoves.slice(0, ply).join(",")),
  );
  reports.push(reportAt(positionKey));

  return { state, reports, analyze, cancel, motion };
}
