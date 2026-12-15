import {
  useContext,
  useEffect,
  useMemo,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";

import { formatSquare, type Game, type Player, type Square } from "@poe2/rules";

import {
  engineEvaluationToneClass,
  formatEngineLoss,
  formatEngineValue,
  formatShare,
  winDrawLoss,
} from "../../board/engine-evaluation.ts";
import { formatHalfPoints } from "../../board/half-points.ts";
import { NOTE } from "../../ui/classes.ts";
import { Chip } from "../../ui/chip.tsx";
import { EngineAnalysisCard, type EngineAnalysisCardControls } from "./engine-analysis-card.tsx";
import type { EngineAnalysisReport, EngineAnalysisState } from "./engine-analysis.ts";
import { DEFAULT_MCTS_NET, MCTS_NET_HANDICAPS } from "./engine-nets.ts";
import { EngineSettingsContext } from "./engine-settings-context.ts";
import { ENGINE_UNSUPPORTED_MESSAGE, engineUnsupportedMessage } from "./engine-support.ts";
import {
  candidateLineAt,
  candidateLoss,
  lineValue,
  reportUnit,
  visibleEngineReport,
} from "./engine-analysis.ts";
import { formatNodesPerSecond } from "./engine-search-rate.ts";
import { LinePreview } from "./line-preview.tsx";
import { linePreviewPosition } from "./line-preview-model.ts";
import type { SearchMotion } from "./search-motion.ts";
import { useSearchProgress } from "./search-progress-context.ts";
import { SearchRing } from "./search-progress.tsx";

export function AnalysisReadout({
  state,
  rootPlayer = 1,
  rootGame,
  selectedRank = 1,
  onSelectLine,
  onPlayLine,
  controls,
  motion = null,
  viewer = 1,
}: {
  readonly state: EngineAnalysisState;
  /** The search under way, or how the last one ended, for the progress bar. */
  readonly motion?: SearchMotion | null;
  readonly rootPlayer?: Player;
  /** Whose side the values are written for. */
  readonly viewer?: Player;
  /** The analyzed position; with it, hovering a line's move previews its board. */
  readonly rootGame?: Game;
  readonly selectedRank?: number;
  readonly onSelectLine?: (rank: number) => void;
  /** Plays a line onto the board through the clicked move. */
  readonly onPlayLine?: (moves: readonly Square[], through: number) => void;
  readonly controls?: EngineAnalysisCardControls | undefined;
}) {
  const report = visibleEngineReport(state);

  return (
    <EngineAnalysisCard
      titleId="engine-analysis-title"
      controls={controls}
      motion={motion}
      tone={rootPlayer}
    >
      <div aria-live="polite" aria-atomic="true">
        {state.status === "unavailable" ? (
          <p className={NOTE}>
            {rootGame === undefined
              ? ENGINE_UNSUPPORTED_MESSAGE
              : engineUnsupportedMessage(rootGame.variant)}
          </p>
        ) : state.status === "idle" ? (
          <p className={NOTE}>Turn on the engine to analyze.</p>
        ) : state.status === "terminal" ? (
          <p className={NOTE}>The board is full.</p>
        ) : state.status === "loading" ? (
          <p className={NOTE}>Loading engine…</p>
        ) : state.status === "analyzing" && report === null ? (
          <SearchingNote live>Searching…</SearchingNote>
        ) : report === null ? (
          <p role="alert" className={NOTE}>
            {state.status === "error" ? state.message : "No analysis is available."}
          </p>
        ) : (
          <div
            className={state.status === "analyzing" && state.progress === null ? "opacity-70" : ""}
          >
            {state.status === "error" ? (
              <p role="alert" className="mb-3 text-xs leading-relaxed text-pen-2-text">
                {state.message} Showing the last result.
              </p>
            ) : null}
            <EngineReport
              report={report}
              rootPlayer={rootPlayer}
              viewer={viewer}
              {...(rootGame === undefined ? {} : { rootGame })}
              selectedRank={selectedRank}
              live
              {...(state.status === "analyzing" ||
              (state.status === "ready" && state.nodesPerSecond !== undefined)
                ? { nodesPerSecond: state.nodesPerSecond }
                : {})}
              {...(onSelectLine === undefined ? {} : { onSelectLine })}
              {...(onPlayLine === undefined ? {} : { onPlayLine })}
            />
          </div>
        )}
      </div>
    </EngineAnalysisCard>
  );
}

export function EngineReport({
  report,
  rootPlayer,
  viewer = 1,
  rootGame,
  selectedRank,
  nodesPerSecond,
  live = false,
  onSelectLine,
  onPlayLine,
}: {
  readonly report: EngineAnalysisReport;
  /** The report is of the position being searched, so the ring follows that search. */
  readonly live?: boolean;
  readonly rootPlayer: Player;
  /** Whose side the values are written for: their lead, or their expected result. */
  readonly viewer?: Player;
  /** The analyzed position; with it, hovering a line's move previews its board. */
  readonly rootGame?: Game;
  readonly selectedRank: number;
  readonly nodesPerSecond?: number | null;
  readonly onSelectLine?: (rank: number) => void;
  /** Plays a line onto the board through the clicked move; its moves become buttons. */
  readonly onPlayLine?: (moves: readonly Square[], through: number) => void;
}) {
  const unit = reportUnit(report);
  const mcts = unit === "winRate";
  const valueOf = (line: EngineAnalysisReport["lines"][number]): number =>
    lineValue(line, unit) ?? 0;
  const value = valueOf(report.lines[0]);
  const selected = candidateLineAt(report, selectedRank);
  const [hovered, setHovered] = useState<HoveredMove | null>(null);

  const hoveredLine =
    hovered === null ? null : (report.lines.find((line) => line.rank === hovered.rank) ?? null);
  const hoveredVariation = hoveredLine === null ? null : variationOf(hoveredLine);
  const preview = useMemo(
    () =>
      rootGame === undefined || hovered === null || hoveredVariation === null
        ? null
        : linePreviewPosition(rootGame.variant, rootGame.moves, hoveredVariation, hovered.index),
    [hovered, hoveredVariation, rootGame],
  );

  // A fixed-position preview would drift from its move, so scrolling closes it.
  useEffect(() => {
    if (hovered === null) {
      return undefined;
    }
    const close = (): void => {
      setHovered(null);
    };
    window.addEventListener("scroll", close, { capture: true, passive: true });
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, { capture: true });
      window.removeEventListener("resize", close);
    };
  }, [hovered]);

  const progress = useSearchProgress();
  const ringed = progress.style === "ring";
  const previewable = rootGame !== undefined;
  // The 3×3 board, and some 5×5 positions, are solved from a table, not searched.
  const searched = !report.exact || report.nodes > 0;
  // A report shows only for the engine the settings name, so its net is theirs.
  const mctsNet = useContext(EngineSettingsContext)?.settings.mctsNet ?? DEFAULT_MCTS_NET;
  const learnedHandicap =
    rootGame === undefined ? null : learnedHandicapNote(report, rootGame, mctsNet);
  const show = (rank: number, index: number, anchor: HTMLElement): void => {
    setHovered({ rank, index, anchor });
  };
  const enter =
    (rank: number, index: number) =>
    (event: PointerEvent<HTMLElement>): void => {
      // Touch has no hover; a tap acts on the move instead.
      if (event.pointerType !== "touch") {
        show(rank, index, event.currentTarget);
      }
    };
  const leave = (): void => {
    setHovered(null);
  };

  const standing = (
    <>
      <p
        className={`num text-2xl leading-none font-medium tracking-tight ${engineEvaluationToneClass(
          value,
        )}`}
      >
        {formatEngineValue(value, unit, viewer)}
        <ValueFor viewer={viewer} mcts={mcts} />
      </p>
      {report.winRate === undefined ? null : (
        <DrawShares winRate={report.winRate} drawRate={report.drawRate ?? 0} viewer={viewer} />
      )}
    </>
  );

  return (
    <>
      {ringed ? (
        <div className="flex items-center gap-3">
          <SearchRing
            motion={live ? progress.motion : null}
            solved={report.exact}
            {...(report.exact ? {} : { label: depthLabel(report) })}
          >
            {report.selectiveDepth === undefined ? (
              formatDepth(report)
            ) : (
              <span className="flex flex-col items-center gap-0.5">
                {formatDepth(report)}
                <span className="text-[9px] font-normal text-ink-3">{report.selectiveDepth}</span>
              </span>
            )}
          </SearchRing>
          <div className="min-w-0">{standing}</div>
        </div>
      ) : (
        standing
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {report.exact ? (
          // Searched to the end of the game, so its depth is only the moves left.
          <Chip>exact</Chip>
        ) : ringed ? null : (
          <Chip>
            depth <span className="num ml-1">{formatDepth(report)}</span>
            {report.selectiveDepth === undefined ? null : (
              // MCTS's depth is its simulations' average; the deepest follows it.
              <span className="num text-ink-3">
                <span aria-hidden="true">/</span>
                <span className="sr-only">, deepest </span>
                {report.selectiveDepth}
              </span>
            )}
          </Chip>
        )}
        {searched ? (
          <Chip>
            <span className="num">{formatNodes(report.nodes)}</span>&nbsp;
            {mcts ? "sims" : "nodes"}
          </Chip>
        ) : null}
        {nodesPerSecond === undefined || !searched ? null : (
          <Chip>
            <span className="num">
              {nodesPerSecond === null ? "—" : formatNodesPerSecond(nodesPerSecond)}
            </span>
            &nbsp;{mcts ? "sims/s" : "nodes/s"}
          </Chip>
        )}
      </div>

      {learnedHandicap === null ? null : (
        <p className="mt-3 text-xs leading-relaxed text-ink-3">{learnedHandicap}</p>
      )}

      <div className="mt-4 border-t border-line pt-3">
        <div className="grid gap-2">
          {report.lines.map((line) => {
            const selectedLine = line.rank === selected.rank;
            const loss = candidateLoss(report, line, rootPlayer);
            const lineStanding = valueOf(line);
            const standing = formatEngineValue(lineStanding, unit, viewer);
            const simulations =
              line.visits === undefined ? null : `${formatCompact(line.visits)} simulations`;
            const cost =
              line.rank === 1
                ? "best line"
                : `${line.exact ? "costs" : "estimated cost"} ${formatEngineLoss(loss, unit)}`;
            const principalVariation = variationOf(line);
            const principalVariationLabel = principalVariation.map(formatSquare).join(" ");
            const selectedTone =
              rootPlayer === 1 ? "border-pen-1 bg-pen-1-soft" : "border-pen-2 bg-pen-2-soft";
            const label = `Line ${String(line.rank)}`;
            return (
              // The select button lies under the row so the moves can be
              // buttons of their own beside it, not nested inside it.
              <div key={line.rank} className="group relative">
                <button
                  type="button"
                  aria-pressed={selectedLine}
                  aria-label={`${label}, ${mcts ? "expected result" : "evaluation"} ${standing} for Player ${String(viewer)}${simulations === null ? "" : `, ${simulations}`}, principal variation ${principalVariationLabel}, ${cost}`}
                  onClick={() => {
                    onSelectLine?.(line.rank);
                  }}
                  className={`absolute inset-0 w-full rounded-md border transition-colors ${
                    selectedLine ? selectedTone : "border-line bg-sunken group-hover:border-ink-3"
                  }`}
                />
                <div className="pointer-events-none relative grid grid-cols-[auto_auto_minmax(0,1fr)] items-center gap-x-2 px-3 py-2.5">
                  <span
                    aria-hidden="true"
                    data-engine-rank={line.rank}
                    data-root-player={rootPlayer}
                    data-selected={selectedLine ? "true" : "false"}
                    className="engine-candidate-rank num flex size-6 items-center justify-center rounded-full border font-bold shadow-lift"
                  >
                    {line.rank}
                  </span>
                  <span
                    aria-hidden="true"
                    className={`num min-w-[4rem] rounded-sm border border-line bg-surface px-2 py-1 text-center text-sm font-semibold shadow-lift ${engineEvaluationToneClass(
                      lineStanding,
                    )}`}
                  >
                    {standing}
                    {line.visits === undefined ? null : (
                      <span className="block text-[10px] leading-tight font-normal text-ink-3">
                        {formatCompact(line.visits)}
                      </span>
                    )}
                  </span>
                  <span className="min-w-0">
                    <span
                      {...(onPlayLine === undefined
                        ? { "aria-hidden": true }
                        : { role: "group", "aria-label": `${label} moves` })}
                      className="num flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm leading-relaxed"
                    >
                      {principalVariation.map((move, index) => {
                        const square = formatSquare(move);
                        const shown = hovered?.rank === line.rank && hovered.index === index;
                        const tone = `${index === 0 ? "font-semibold text-ink" : "text-ink-2"} pointer-events-auto -mx-1 rounded-sm px-1 transition-colors ${
                          previewable
                            ? `hover:bg-surface hover:text-ink hover:shadow-[inset_0_0_0_1px_var(--line)] ${shown ? "bg-surface text-ink" : ""}`
                            : ""
                        }`;
                        const hover = previewable
                          ? { onPointerEnter: enter(line.rank, index), onPointerLeave: leave }
                          : {};

                        return onPlayLine === undefined ? (
                          // Without a board to play on, a move still selects its line.
                          <span
                            key={`${String(index)}-${square}`}
                            {...hover}
                            onClick={() => {
                              onSelectLine?.(line.rank);
                            }}
                            className={`${tone} cursor-pointer`}
                          >
                            {square}
                          </span>
                        ) : (
                          <button
                            key={`${String(index)}-${square}`}
                            type="button"
                            // One tab stop per line; arrows move between its moves.
                            tabIndex={index === 0 ? 0 : -1}
                            aria-label={`Play ${label.toLowerCase()} through ${square}, move ${String(index + 1)} of ${String(principalVariation.length)}`}
                            {...hover}
                            {...(previewable
                              ? {
                                  onFocus: (event: FocusEvent<HTMLButtonElement>) => {
                                    show(line.rank, index, event.currentTarget);
                                  },
                                  onBlur: leave,
                                }
                              : {})}
                            onKeyDown={moveFocusWithArrows}
                            onClick={() => {
                              setHovered(null);
                              onPlayLine(principalVariation, index);
                            }}
                            className={`${tone} cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-pen-1`}
                          >
                            {square}
                          </button>
                        );
                      })}
                    </span>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <p className="mt-2 text-xs text-ink-3">
        Engine {report.engineVersion} · API {report.apiVersion}
      </p>
      {hovered === null || preview === null ? null : (
        <LinePreview anchor={hovered.anchor} position={preview} />
      )}
    </>
  );
}

/** "Depth 9", or with MCTS "Depth 22.4, deepest 44". */
function depthLabel(report: EngineAnalysisReport): string {
  return report.selectiveDepth === undefined
    ? `Depth ${formatDepth(report)}`
    : `Depth ${formatDepth(report)}, deepest ${String(report.selectiveDepth)}`;
}

/**
 * Minimax's depth, a whole number, or MCTS's, its simulations' average depth
 * in the tree: "9", "22.4". The engine gives MCTS's to two decimals; one is
 * written, rounded down as the engine rounds, since its net reaches past 20
 * and two would not fit the ring. A whole one keeps its decimal ("6.0"), so
 * the number keeps its width as it grows.
 */
function formatDepth(report: EngineAnalysisReport): string {
  if (report.selectiveDepth === undefined) {
    return String(report.completedDepth);
  }
  const hundredths = Math.round(report.completedDepth * 100);
  return (Math.floor(hundredths / 10) / 10).toFixed(1);
}

/** A note while a search has nothing to show yet; with the ring style, beside a ring. */
export function SearchingNote({
  live = false,
  children,
}: {
  /** The note is of the position being searched, so the ring follows that search. */
  readonly live?: boolean;
  readonly children: ReactNode;
}) {
  const progress = useSearchProgress();
  if (progress.style !== "ring") {
    return <p className={NOTE}>{children}</p>;
  }
  return (
    <div className="flex items-center gap-3">
      <SearchRing motion={live ? progress.motion : null}>…</SearchRing>
      <p className={NOTE}>{children}</p>
    </div>
  );
}

/**
 * Whose number it is, after it: "for Player 2", or with MCTS's "expected
 * score for Player 2", a win counting 1 and a draw ½, which the wins, draws
 * and losses under it spell out.
 */
export function ValueFor({ viewer, mcts }: { readonly viewer: Player; readonly mcts: boolean }) {
  return (
    <span className="ml-2 font-sans text-sm font-normal tracking-normal text-ink-3">
      {mcts ? "expected result " : ""}for Player {viewer}
    </span>
  );
}

interface HoveredMove {
  readonly rank: number;
  /** Index of the hovered move within the line. */
  readonly index: number;
  readonly anchor: HTMLElement;
}

/** Left and Right, Home and End move focus among one line's moves. */
function moveFocusWithArrows(event: KeyboardEvent<HTMLButtonElement>): void {
  const moves = [...(event.currentTarget.parentElement?.querySelectorAll("button") ?? [])];
  const at = moves.indexOf(event.currentTarget);
  const target =
    event.key === "ArrowRight"
      ? moves[at + 1]
      : event.key === "ArrowLeft"
        ? moves[at - 1]
        : event.key === "Home"
          ? moves[0]
          : event.key === "End"
            ? moves.at(-1)
            : undefined;
  if (
    event.key === "ArrowRight" ||
    event.key === "ArrowLeft" ||
    event.key === "Home" ||
    event.key === "End"
  ) {
    // Also keeps the page's own Left and Right shortcuts from moving the board.
    event.preventDefault();
  }
  target?.focus();
}

/**
 * The viewer's wins, draws and losses under MCTS's expected result, which
 * counts a draw half: always shown, at 0% draws too, so the number reads the
 * same whether or not the handicap lets the game draw.
 */
export function DrawShares({
  winRate,
  drawRate,
  viewer,
}: {
  readonly winRate: number;
  readonly drawRate: number;
  readonly viewer: Player;
}) {
  const { win, draw, loss } = winDrawLoss(winRate, drawRate, viewer);
  return (
    <p className="num mt-1.5 text-xs text-ink-3">
      {formatShare(win)} win · {formatShare(draw)} draw · {formatShare(loss)} loss
    </p>
  );
}

/** A line with no reported continuation still has its first move. */
function variationOf(line: EngineAnalysisReport["lines"][number]): readonly Square[] {
  return line.principalVariation.length === 0 ? [line.move] : line.principalVariation;
}

function formatNodes(nodes: number): string {
  return new Intl.NumberFormat("en", { maximumFractionDigits: 0 }).format(nodes);
}

const COMPACT = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

/** "12K", "1.2M". */
function formatCompact(count: number): string {
  return COMPACT.format(count);
}

/**
 * Under a handicap outside those MCTS's net learned from, its expected results
 * are rough: one that learned at a single handicap, early in the game and
 * right only late in it. A report from a net has win rates and no margin.
 */
function learnedHandicapNote(report: EngineAnalysisReport, game: Game, net: string): string | null {
  const learned = MCTS_NET_HANDICAPS[net];
  const handicap = game.variant.handicapHalfPoints;
  if (
    learned === undefined ||
    report.winRate === undefined ||
    report.evaluationHalfPoints !== null ||
    (handicap >= learned.fewest && handicap <= learned.most)
  ) {
    return null;
  }
  return learned.fewest === learned.most
    ? `MCTS's net learned with a ${formatHalfPoints(learned.fewest)}-point handicap, so its expected results under this one are rough until late in the game.`
    : `MCTS's net learned with handicaps from ${formatHalfPoints(learned.fewest)} to ${formatHalfPoints(learned.most)} points, so its expected results under this one are rough.`;
}
