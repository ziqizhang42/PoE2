/** Both players' remaining time, move by move, in the players' colors. */

import { useMemo, useRef, useState, type CSSProperties, type PointerEvent } from "react";

import { PLAYER_ONE, PLAYER_TWO, type Player } from "@poe2/rules";

import { formatClock } from "../time-control.ts";
import {
  clockSamples,
  clockScaleMs,
  describeClockSamples,
  sampleLabel,
  tailPlayer,
  type ClockSample,
  type ClockTrace,
} from "./clock-graph-model.ts";

const VIEW_WIDTH = 1_000;
const VIEW_HEIGHT = 100;

const LINE: Record<Player, string> = { 1: "stroke-pen-1", 2: "stroke-pen-2" };
const FILL: Record<Player, string> = { 1: "bg-pen-1", 2: "bg-pen-2" };
const HALO: Record<Player, string> = { 1: "bg-pen-1/30", 2: "bg-pen-2/30" };
const PLAYERS: readonly Player[] = [PLAYER_ONE, PLAYER_TWO];

export function ClockGraph({
  trace,
  throughPly,
  axisEndPly,
}: {
  readonly trace: ClockTrace;
  /** Last ply drawn, so a replay grows as it plays. Defaults to every move. */
  readonly throughPly?: number;
  /** Last ply on the horizontal axis. */
  readonly axisEndPly: number;
}) {
  const samples = useMemo(() => clockSamples(trace, throughPly), [trace, throughPly]);
  const top = clockScaleMs(trace);
  const axisEnd = Math.max(1, axisEndPly, samples.length - 1);
  const [cursor, setCursor] = useState<number | null>(null);
  const plot = useRef<HTMLDivElement>(null);

  const x = (ply: number): number => (ply / axisEnd) * 100;
  const y = (milliseconds: number): number => 100 - (milliseconds / top) * 100;

  const latest = samples.at(-1);
  // Scrubbing back can leave the cursor past the samples still drawn.
  const hovered = cursor === null ? null : (samples[Math.min(cursor, samples.length - 1)] ?? null);
  const live = latest?.kind === "live" ? tailPlayer(trace) : null;
  const ticks = [trace.initialMs, trace.initialMs / 2, 0];

  const onPointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    const box = plot.current?.getBoundingClientRect();
    if (box === undefined || box.width === 0) {
      return;
    }
    const fraction = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    setCursor(Math.min(samples.length - 1, Math.round(fraction * axisEnd)));
  };

  return (
    <figure className="m-0">
      <figcaption className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-2">
        <LegendKey player={PLAYER_ONE} />
        <LegendKey player={PLAYER_TWO} />
      </figcaption>

      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2">
        <div aria-hidden="true" className="relative h-40 w-9">
          <div className="absolute inset-y-2.5 right-0 left-0">
            {ticks.map((tick) => (
              <span
                key={tick}
                className="num absolute right-0 -translate-y-1/2 text-[11px] leading-none text-ink-3"
                style={{ top: `${String(y(tick))}%` }}
              >
                {formatClock(tick)}
              </span>
            ))}
          </div>
        </div>

        <div
          ref={plot}
          role="img"
          aria-label={describeClockSamples(samples)}
          className="relative h-40 touch-pan-y rounded-sm bg-sunken"
          onPointerMove={onPointerMove}
          onPointerLeave={() => {
            setCursor(null);
          }}
        >
          {/* Inset so the dots at either end are never clipped. */}
          <div aria-hidden="true" className="absolute inset-2.5">
            <svg
              viewBox={`0 0 ${String(VIEW_WIDTH)} ${String(VIEW_HEIGHT)}`}
              preserveAspectRatio="none"
              className="absolute inset-0 size-full overflow-visible"
            >
              {ticks.map((tick) => (
                <line
                  key={tick}
                  x1={0}
                  x2={VIEW_WIDTH}
                  y1={y(tick)}
                  y2={y(tick)}
                  className="stroke-line"
                  strokeWidth={1}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              {hovered === null ? null : (
                <line
                  x1={(x(hovered.ply) / 100) * VIEW_WIDTH}
                  x2={(x(hovered.ply) / 100) * VIEW_WIDTH}
                  y1={0}
                  y2={VIEW_HEIGHT}
                  className="stroke-ink-3"
                  strokeWidth={1}
                  vectorEffect="non-scaling-stroke"
                />
              )}
              {PLAYERS.map((player) => (
                <path
                  key={player}
                  d={linePath(samples, player, x, y)}
                  className={`fill-none ${LINE[player]}`}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            </svg>

            {latest === undefined
              ? null
              : PLAYERS.map((player) => (
                  <Dot
                    key={player}
                    player={player}
                    left={x(latest.ply)}
                    top={y(balanceOf(latest, player))}
                    running={live === player}
                  />
                ))}

            {hovered === null || hovered === latest
              ? null
              : PLAYERS.map((player) => (
                  <Dot
                    key={player}
                    player={player}
                    left={x(hovered.ply)}
                    top={y(balanceOf(hovered, player))}
                    running={false}
                  />
                ))}

            {hovered === null ? null : <Tooltip sample={hovered} left={x(hovered.ply)} />}
          </div>
        </div>

        <span aria-hidden="true" />
        <div aria-hidden="true" className="mt-1.5 flex justify-between text-[11px] text-ink-3">
          <span>Start</span>
          <span className="num">Move {axisEnd}</span>
        </div>
      </div>
    </figure>
  );
}

function linePath(
  samples: readonly ClockSample[],
  player: Player,
  x: (ply: number) => number,
  y: (milliseconds: number) => number,
): string {
  return samples
    .map((sample, index) => {
      const px = (x(sample.ply) / 100) * VIEW_WIDTH;
      const py = (y(balanceOf(sample, player)) / 100) * VIEW_HEIGHT;
      return `${index === 0 ? "M" : "L"}${px.toFixed(2)} ${py.toFixed(2)}`;
    })
    .join(" ");
}

function balanceOf(sample: ClockSample, player: Player): number {
  return player === PLAYER_ONE ? sample.playerOne : sample.playerTwo;
}

function LegendKey({ player }: { readonly player: Player }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden="true" className={`h-0.5 w-3.5 rounded-full ${FILL[player]}`} />
      Player {player}
    </span>
  );
}

function Dot({
  player,
  left,
  top,
  running,
}: {
  readonly player: Player;
  readonly left: number;
  readonly top: number;
  readonly running: boolean;
}) {
  const position: CSSProperties = { left: `${String(left)}%`, top: `${String(top)}%` };

  return (
    <>
      {running ? (
        <span
          className={`absolute size-5 -translate-1/2 rounded-full motion-safe:animate-pulse ${HALO[player]}`}
          style={position}
        />
      ) : null}
      <span
        className={`absolute size-2.5 -translate-1/2 rounded-full ring-2 ring-sunken ${FILL[player]}`}
        style={position}
      />
    </>
  );
}

function Tooltip({ sample, left }: { readonly sample: ClockSample; readonly left: number }) {
  // Sit beside the crosshair, on whichever side has room.
  const side: CSSProperties =
    left <= 50
      ? { left: `calc(${String(left)}% + 0.75rem)` }
      : { right: `calc(${String(100 - left)}% + 0.75rem)` };

  return (
    <div
      className="pointer-events-none absolute -top-1 z-10 min-w-36 rounded-md border border-line bg-surface px-2.5 py-2 text-xs shadow-lift"
      style={side}
    >
      <p className="mb-1 font-medium text-ink">{sampleLabel(sample)}</p>
      {PLAYERS.map((player) => (
        <p key={player} className="flex items-center gap-1.5 text-ink-2">
          <span aria-hidden="true" className={`size-2 rounded-full ${FILL[player]}`} />
          Player {player}
          <span className="num ml-auto pl-3 text-ink">
            {formatClock(balanceOf(sample, player))}
          </span>
        </p>
      ))}
    </div>
  );
}
