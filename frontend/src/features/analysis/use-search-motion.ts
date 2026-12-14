import { useMemo, useRef, useState } from "react";

import type { SearchLimit, SearchMotion, SearchSpan } from "./search-motion.ts";

export interface SearchMotionControl {
  readonly motion: SearchMotion | null;
  /** A new search, or run of searches, waits for the engine; gives its id. */
  readonly begin: (span?: SearchSpan) => number;
  /** The engine started one of its searches. */
  readonly started: (id: number, limit: SearchLimit | null, span?: SearchSpan) => void;
  /** It completed a depth, or found a new best move. */
  readonly reported: (id: number, nodes: number, nodesPerSecond: number | null) => void;
  /** It ended; without `elapsedMs`, it is counted from its start. */
  readonly ended: (id: number, how: "limit" | "solved" | "stopped", elapsedMs?: number) => void;
  /** No search to show, as on another position. */
  readonly clear: () => void;
}

/** What the Engine card's progress bar follows, kept by a hook that runs searches. */
export function useSearchMotion(): SearchMotionControl {
  const [motion, setMotion] = useState<SearchMotion | null>(null);
  const nextId = useRef(0);

  const control = useMemo(() => {
    // Only the latest search, or run, moves the bar.
    const update = (id: number, next: (current: SearchMotion) => SearchMotion | null): void => {
      setMotion((current) => (current?.id === id ? next(current) : current));
    };
    return {
      begin(span?: SearchSpan): number {
        nextId.current += 1;
        const id = nextId.current;
        setMotion({ phase: "waiting", id, ...(span === undefined ? {} : { span }) });
        return id;
      },
      started(id: number, limit: SearchLimit | null, span?: SearchSpan): void {
        const startedAt = performance.now();
        update(id, () => ({
          phase: "searching",
          id,
          startedAt,
          limit,
          nodes: 0,
          reports: 0,
          reportedAt: startedAt,
          nodesPerSecond: null,
          ...(span === undefined ? {} : { span }),
        }));
      },
      reported(id: number, nodes: number, nodesPerSecond: number | null): void {
        const reportedAt = performance.now();
        update(id, (current) =>
          current.phase === "searching"
            ? { ...current, nodes, reports: current.reports + 1, reportedAt, nodesPerSecond }
            : current,
        );
      },
      ended(id: number, how: "limit" | "solved" | "stopped", elapsedMs?: number): void {
        const now = performance.now();
        update(id, (current) => ({
          phase: "ended",
          id,
          how,
          elapsedMs: elapsedMs ?? (current.phase === "searching" ? now - current.startedAt : 0),
          ...(current.span === undefined ? {} : { span: current.span }),
        }));
      },
      clear(): void {
        setMotion(null);
      },
    };
  }, []);

  return { motion, ...control };
}
