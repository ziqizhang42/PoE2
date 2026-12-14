import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { SEARCH_TONE } from "./search-progress-context.ts";
import {
  searchBarState,
  searchFraction,
  spannedFraction,
  type SearchMotion,
  type SearchProgressStyle,
} from "./search-motion.ts";

/**
 * Writes how far the search has come into the element's `--search-p`, each
 * frame while it runs, without rendering again. The bar never goes back
 * within one search, as an estimate between reports might.
 *
 * `spanned` draws a run of searches, such as a whole game's, as one bar;
 * otherwise each search fills the bar on its own.
 */
function useSearchFill<T extends Element>(motion: SearchMotion | null, spanned: boolean) {
  const ref = useRef<T>(null);
  const shown = useRef({ key: "", fraction: 0 });

  useLayoutEffect(() => {
    const element = ref.current;
    if (!(element instanceof HTMLElement || element instanceof SVGElement) || motion === null) {
      return undefined;
    }
    const key =
      spanned || motion.phase !== "searching"
        ? String(motion.id)
        : `${String(motion.id)}@${String(motion.startedAt)}`;
    if (shown.current.key !== key) {
      // A stop keeps the bar where it was; a new search starts it again.
      const keep =
        motion.phase === "ended" && shown.current.key.split("@")[0] === String(motion.id);
      shown.current = { key, fraction: keep ? shown.current.fraction : 0 };
    }
    const fractionAt = spanned ? spannedFraction : searchFraction;
    const paint = (): void => {
      const fraction = fractionAt(motion, performance.now());
      if (fraction === null) {
        element.dataset["indeterminate"] = "";
      } else {
        delete element.dataset["indeterminate"];
        shown.current.fraction = Math.max(shown.current.fraction, fraction);
      }
      element.style.setProperty("--search-p", shown.current.fraction.toFixed(4));
    };
    paint();
    if (motion.phase !== "searching" || typeof requestAnimationFrame !== "function") {
      return undefined;
    }
    let frame = requestAnimationFrame(function loop() {
      paint();
      frame = requestAnimationFrame(loop);
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [motion, spanned]);

  return ref;
}

/** A pulse where the bar has got to, each time the search completes a depth. */
function DepthTick({ motion }: { readonly motion: SearchMotion }) {
  return motion.phase === "searching" && motion.reports > 0 ? (
    // A new key starts the pulse again.
    <span key={motion.reports} className="search-tick" />
  ) : null;
}

/** A thin line under the card's header, with a soft light at its tip. */
export function SearchProgressLine({ motion }: { readonly motion: SearchMotion | null }) {
  const ref = useSearchFill<HTMLSpanElement>(motion, true);
  if (motion === null) {
    return null;
  }
  return (
    <span
      ref={ref}
      aria-hidden="true"
      data-testid="search-progress"
      data-style="line"
      data-search={searchBarState(motion)}
      className="search-progress search-line"
    >
      <span className="search-line-fill" />
      <span className="search-head" />
      <DepthTick motion={motion} />
    </span>
  );
}

/** The card's own top edge, lit along its length as the search runs. */
export function SearchProgressEdge({ motion }: { readonly motion: SearchMotion | null }) {
  const ref = useSearchFill<HTMLSpanElement>(motion, true);
  if (motion === null) {
    return null;
  }
  return (
    <span
      ref={ref}
      aria-hidden="true"
      data-testid="search-progress"
      data-style="edge"
      data-search={searchBarState(motion)}
      className="search-progress search-edge"
    >
      <span className="search-edge-wash" />
      <span className="search-edge-fill" />
      <span className="search-edge-glow" />
      <DepthTick motion={motion} />
    </span>
  );
}

/**
 * A ring around the search's depth that closes as the search runs, and rests
 * full, dimmed, once it is done. A solved position shows a tick instead.
 */
export function SearchRing({
  motion,
  children,
  solved = false,
  label,
}: {
  /** The search of the position the ring is beside; null once it is not the one searched. */
  readonly motion: SearchMotion | null;
  /** The depth, or what stands for it. */
  readonly children?: ReactNode;
  readonly solved?: boolean;
  /** Read out in place of the ring. */
  readonly label?: string;
}) {
  const ref = useSearchFill<HTMLSpanElement>(motion, false);
  return (
    <span
      ref={ref}
      {...(label === undefined ? { "aria-hidden": true } : { role: "img", "aria-label": label })}
      data-testid="search-ring"
      data-search={motion === null ? "rest" : searchBarState(motion)}
      data-solved={solved ? "true" : "false"}
      className="search-ring"
    >
      <svg viewBox="0 0 44 44" className="search-ring-svg" aria-hidden="true">
        <circle className="search-ring-track" cx="22" cy="22" r="19" pathLength={100} />
        <circle
          className="search-ring-arc"
          cx="22"
          cy="22"
          r="19"
          pathLength={100}
          transform="rotate(-90 22 22)"
        />
      </svg>
      <span className="search-ring-comet" />
      {/* A new depth pops in. */}
      <span
        key={String(solved) + String(children)}
        className="search-ring-label num"
        aria-hidden="true"
      >
        {solved ? (
          <svg viewBox="0 0 16 16" className="search-ring-check">
            <path d="M3.5 8.5 6.5 11.5 12.5 4.5" pathLength={20} />
          </svg>
        ) : (
          children
        )}
      </span>
    </span>
  );
}

const DEMO_LIMIT_MS = 2_200;
const DEMO_REPORTS_MS = [90, 200, 380, 700, 1_200, 1_900];

/**
 * A pretend search, over and over, to show a style in the settings: every
 * third one solves its position partway.
 */
function useDemoMotion(): SearchMotion {
  const [motion, setMotion] = useState<SearchMotion>({ phase: "waiting", id: 0 });

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    let run = 0;
    const later = (ms: number, act: () => void): void => {
      timers.push(setTimeout(act, ms));
    };
    const start = (): void => {
      run += 1;
      const id = run;
      const solvesAt = id % 3 === 0 ? DEMO_LIMIT_MS * 0.55 : null;
      const startedAt = performance.now();
      setMotion({
        phase: "searching",
        id,
        startedAt,
        limit: { kind: "time", timeMs: DEMO_LIMIT_MS },
        nodes: 0,
        reports: 0,
        reportedAt: startedAt,
        nodesPerSecond: null,
      });
      for (const at of DEMO_REPORTS_MS.filter((ms) => solvesAt === null || ms < solvesAt)) {
        later(at, () => {
          setMotion((current) =>
            current.phase === "searching" && current.id === id
              ? { ...current, reports: current.reports + 1, reportedAt: performance.now() }
              : current,
          );
        });
      }
      const endsAt = solvesAt ?? DEMO_LIMIT_MS;
      later(endsAt, () => {
        setMotion({
          phase: "ended",
          id,
          how: solvesAt === null ? "limit" : "solved",
          elapsedMs: endsAt,
        });
        later(1_300, start);
      });
    };
    later(400, start);
    return () => {
      for (const timer of timers) {
        clearTimeout(timer);
      }
    };
  }, []);

  return motion;
}

/** A small Engine card running a pretend search, to show how a style looks. */
export function SearchProgressPreview({ style }: { readonly style: SearchProgressStyle }) {
  const motion = useDemoMotion();
  const depth = motion.phase === "searching" ? Math.min(9, 3 + motion.reports) : 9;
  const solved = motion.phase === "ended" && motion.how === "solved";

  return (
    <div
      aria-hidden="true"
      data-testid="search-progress-preview"
      className={`relative w-56 rounded-md border border-line bg-surface px-3 pt-2.5 pb-3 shadow-lift ${SEARCH_TONE[1]}`}
    >
      {style === "edge" ? <SearchProgressEdge motion={motion} /> : null}
      <div className="relative mb-2.5 flex items-center justify-between font-display text-xs font-semibold text-ink">
        Engine
        <span className="num font-sans text-[10px] font-normal text-ink-3">2.2 sec</span>
        {style === "line" ? <SearchProgressLine motion={motion} /> : null}
      </div>
      <div className="flex items-center gap-2.5">
        {style === "ring" ? (
          <SearchRing motion={motion} solved={solved}>
            {depth}
          </SearchRing>
        ) : null}
        <span className="num text-lg leading-none font-medium text-pen-1-text">
          {solved ? "+0.5" : "+1.5"}
        </span>
        {style === "ring" ? null : (
          <span className="num rounded-full bg-sunken px-2 py-0.5 text-[10px] text-ink-2">
            {solved ? "exact" : `depth ${String(depth)}`}
          </span>
        )}
      </div>
    </div>
  );
}
