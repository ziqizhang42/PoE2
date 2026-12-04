import { useId, useState, type ReactNode } from "react";

import { formatSquare, type Square } from "@poe2/rules";

import { CARD, NOTE, TABLE, TABLE_SCROLL, TD, TH } from "../../ui/classes.ts";
import { CHIP_GROUP, ToggleChip } from "../../ui/toggle-chip.tsx";
import { formatMoveTime } from "../time-control.ts";
import { UNTIMED } from "./clock-graph-model.ts";

type MovesView = "list" | "time";

export function MoveHistory({
  moves,
  moveTimesMs,
  clockGraph = null,
  clockUnavailable = UNTIMED,
}: {
  readonly moves: readonly Square[];
  readonly moveTimesMs?: readonly number[];
  /** The remaining-time graph; null greys out the Time left view. */
  readonly clockGraph?: ReactNode;
  /** Why there is no graph, for the greyed-out option. */
  readonly clockUnavailable?: string;
}) {
  const [view, setView] = useState<MovesView>("list");
  const name = useId();
  const reasonId = useId();
  const hasClock = clockGraph !== null;
  const showTime = view === "time" && hasClock;

  return (
    <section className={CARD} aria-labelledby="moves-title">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2
          id="moves-title"
          className="flex items-baseline gap-2 font-display text-sm font-semibold text-ink"
        >
          Moves <span className="num font-normal text-ink-3">{moves.length} played</span>
        </h2>

        <div role="radiogroup" aria-label="Show moves as" className={CHIP_GROUP}>
          <ToggleChip
            type="radio"
            name={name}
            size="sm"
            label="List"
            checked={!showTime}
            onChange={() => {
              setView("list");
            }}
          />
          {/* A disabled chip ignores the pointer, so its wrapper carries the tooltip. */}
          <span className="inline-flex" title={hasClock ? undefined : clockUnavailable}>
            <ToggleChip
              type="radio"
              name={name}
              size="sm"
              label="Time left"
              checked={showTime}
              disabled={!hasClock}
              {...(hasClock ? {} : { "aria-describedby": reasonId })}
              onChange={() => {
                setView("time");
              }}
            />
          </span>
          {hasClock ? null : (
            <span id={reasonId} className="sr-only">
              {clockUnavailable}
            </span>
          )}
        </div>
      </div>

      {showTime ? clockGraph : <MoveList moves={moves} moveTimesMs={moveTimesMs} />}
    </section>
  );
}

function MoveList({
  moves,
  moveTimesMs,
}: {
  readonly moves: readonly Square[];
  readonly moveTimesMs: readonly number[] | undefined;
}) {
  if (moves.length === 0) {
    return <p className={NOTE}>Nothing has been played yet.</p>;
  }

  const turns = Math.ceil(moves.length / 2);

  return (
    <div className={`${TABLE_SCROLL} max-h-72 overflow-y-auto`}>
      <table className={TABLE}>
        <caption className="sr-only">Every move played, in order</caption>
        <thead>
          <tr>
            <th className={`${TH} pl-2.5`}>Turn</th>
            <th className={TH}>Player 1</th>
            <th className={`${TH} pr-2.5`}>Player 2</th>
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: turns }, (_unused, turn) => {
            const first = moves[turn * 2];
            const second = moves[turn * 2 + 1];

            return (
              <tr key={turn}>
                <td className={`${TD} num pl-2.5 text-ink-3`}>{turn + 1}</td>
                <td className={`${TD} num text-pen-1-text`}>
                  {first === undefined ? "" : formatSquare(first)}
                  <MoveTime milliseconds={moveTimesMs?.[turn * 2]} />
                </td>
                <td className={`${TD} num pr-2.5 text-pen-2-text`}>
                  {second === undefined ? "" : formatSquare(second)}
                  <MoveTime milliseconds={moveTimesMs?.[turn * 2 + 1]} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function MoveTime({ milliseconds }: { readonly milliseconds: number | undefined }) {
  if (milliseconds === undefined) {
    return null;
  }

  return (
    <span className="ml-1.5 text-xs text-ink-3">
      {formatMoveTime(milliseconds)}
      <span className="sr-only"> spent on this move</span>
    </span>
  );
}
