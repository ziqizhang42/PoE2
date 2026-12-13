import { useId, useState, useSyncExternalStore, type CSSProperties } from "react";
import { useNavigate } from "react-router";

import type { TimeControl } from "@poe2/protocol";
import {
  PLAYER_ONE,
  PLAYER_TWO,
  scoreBoard,
  STANDARD_VARIANT,
  type Player,
  type Variant,
} from "@poe2/rules";

import { BOT_TITLE, useDocumentTitle } from "../../app/document-title.ts";
import { botGamePath, botReviewPath } from "../../app/routes.ts";
import { formatHalfPoints } from "../../board/half-points.ts";
import { useClock } from "../../runtime/context.ts";
import { Button, LinkButton } from "../../ui/button.tsx";
import {
  CARD,
  CARD_TITLE,
  EYEBROW,
  H_XL,
  HINT,
  ICON_BUTTON,
  ICON_BUTTON_IDLE,
  NOTE,
  STACK,
  TWO_UP,
} from "../../ui/classes.ts";
import { TrashIcon } from "../../ui/icons.tsx";
import { StepSlider } from "../../ui/step-slider.tsx";
import { CHIP_GROUP, ToggleChip } from "../../ui/toggle-chip.tsx";
import { engineNet } from "../analysis/engine-nets.ts";
import { NetSelect } from "../analysis/net-select.tsx";
import { TimeControlFieldset } from "../lobby/time-control-field.tsx";
import {
  DEFAULT_TIME_CONTROL_FIELDS,
  parseTimeControl,
  type TimeControlField,
  type TimeControlFields,
} from "../lobby/time-control-form.ts";
import { describeMargin, resultFor } from "../outcome.ts";
import { formatTimeControl } from "../time-control.ts";
import { BoardSizeChips, HandicapSlider } from "../variant-fields.tsx";
import { formatBoardSize, startingHandicap } from "../variant.ts";
import { botGameOutcome, botGamePosition, startBotGame, type BotGame } from "./bot-game.ts";
import {
  botGameStore,
  readBotSetup,
  writeBotSetup,
  type BotGameStore,
  type BotSetup,
} from "./bot-game-storage.ts";
import {
  BOT_SEARCHES,
  DEFAULT_BOT_OPPONENT,
  describeOpponent,
  describeSearch,
  formatLimit,
  limitOf,
  limitStops,
  limitValue,
  MENACES,
  opponentMenace,
  opponentNet,
  playsPerfectly,
  searchName,
  withLimit,
  withLimitKind,
  withSearch,
  type BotOpponent,
  type Menace,
} from "./bot-opponent.ts";

type SeatChoice = Player | "random";

const SEAT_CHOICES: readonly { readonly label: string; readonly seat: SeatChoice }[] = [
  { label: "Player 1", seat: PLAYER_ONE },
  { label: "Player 2", seat: PLAYER_TWO },
  { label: "Random", seat: "random" },
];

const LIMIT_KINDS = [
  { label: "Node limit", kind: "nodes" },
  { label: "Time limit", kind: "time" },
] as const;

const DEFAULT_SETUP: BotSetup = {
  seat: PLAYER_ONE,
  variant: STANDARD_VARIANT,
  opponent: DEFAULT_BOT_OPPONENT,
  timeControl: { kind: "untimed", initialMs: null, incrementMs: null },
};

/** Where to play the bot: a new game's choices, and the games kept in this browser. */
export function BotPage({
  store = botGameStore,
  random = Math.random,
}: {
  readonly store?: BotGameStore;
  /** Picks your seat when you leave it to chance. */
  readonly random?: () => number;
}) {
  useDocumentTitle(BOT_TITLE);
  const clock = useClock();
  const navigate = useNavigate();
  const [initial] = useState(() => readBotSetup() ?? DEFAULT_SETUP);
  const [seat, setSeat] = useState<SeatChoice>(initial.seat);
  const [variant, setVariant] = useState<Variant>(initial.variant);
  const [opponent, setOpponent] = useState<BotOpponent>(initial.opponent);
  const [timeFields, setTimeFields] = useState<TimeControlFields>(() =>
    fieldsOf(initial.timeControl),
  );
  const [timeError, setTimeError] = useState<{
    field: TimeControlField;
    message: string;
  } | null>(null);
  const games = useSyncExternalStore(store.subscribe, store.games);
  const handicap = describeHandicap(seat, variant);

  const start = (): void => {
    const parsed = parseTimeControl(timeFields);
    if (!parsed.ok) {
      setTimeError({ field: parsed.field, message: parsed.message });
      document.getElementById(`time-${parsed.field}`)?.focus();
      return;
    }
    setTimeError(null);
    writeBotSetup({ seat, variant, opponent, timeControl: parsed.control });
    const game = startBotGame({
      id: crypto.randomUUID(),
      now: clock.wallNow(),
      variant,
      humanSeat: seat === "random" ? (random() < 0.5 ? PLAYER_ONE : PLAYER_TWO) : seat,
      opponent,
      timeControl: parsed.control,
    });
    store.save(game);
    void navigate(botGamePath(game.id));
  };

  return (
    <div className={TWO_UP}>
      <div className={STACK}>
        <div>
          <p className={EYEBROW}>Bot</p>
          <h1 className={H_XL}>Play the bot</h1>
        </div>

        <section className={CARD} aria-labelledby="new-bot-game-title">
          <h2 id="new-bot-game-title" className={CARD_TITLE}>
            New game
          </h2>

          <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-5">
            <fieldset className="border-0 p-0">
              <legend className="mb-2 text-sm font-medium text-ink">You play as</legend>
              <div className={CHIP_GROUP}>
                {SEAT_CHOICES.map((choice) => (
                  <ToggleChip
                    key={choice.label}
                    type="radio"
                    name="bot-seat"
                    label={choice.label}
                    checked={seat === choice.seat}
                    onChange={() => {
                      setSeat(choice.seat);
                    }}
                  />
                ))}
              </div>
            </fieldset>

            <fieldset className="border-0 p-0">
              <legend className="mb-2 text-sm font-medium text-ink">Board</legend>
              <BoardSizeChips idPrefix="bot" variant={variant} onChange={setVariant} />
            </fieldset>
          </div>

          <div className="mt-4">
            <HandicapSlider
              variant={variant}
              onChange={(handicapHalfPoints) => {
                setVariant({ ...variant, handicapHalfPoints });
              }}
            />
            {handicap === null ? null : <p className={HINT}>{handicap}</p>}
          </div>

          <fieldset className="mt-5 border-0 p-0">
            <legend className="mb-2 text-sm font-medium text-ink">Bot settings</legend>
            {playsPerfectly(variant.boardSize) ? (
              <p className={NOTE}>{describePerfectPlay(seat, variant)}</p>
            ) : (
              <OpponentFields opponent={opponent} onChange={setOpponent} />
            )}
          </fieldset>

          <TimeControlFieldset
            fields={timeFields}
            error={timeError}
            disabled={false}
            subject="you"
            onChange={(fields) => {
              setTimeFields(fields);
              setTimeError(null);
            }}
          />

          <div className="mt-6 flex flex-wrap items-center gap-2">
            <Button variant="primary" onClick={start}>
              Start game
            </Button>
          </div>
        </section>
      </div>

      <div className={STACK}>
        <BotGamesCard games={games} onRemove={store.remove} />
      </div>
    </div>
  );
}

function OpponentFields({
  opponent,
  onChange,
}: {
  readonly opponent: BotOpponent;
  readonly onChange: (opponent: BotOpponent) => void;
}) {
  const netNoteId = useId();
  const net = opponentNet(opponent);
  const menace = opponentMenace(opponent);
  const stops = limitStops(opponent.search, opponent.limit.kind);
  const index = Math.max(0, stops.indexOf(limitValue(opponent.limit)));
  const lowest = stops[0] ?? 0;
  const highest = stops.at(-1) ?? 0;
  const limitLabel =
    opponent.limit.kind === "time"
      ? "Time per move"
      : opponent.search === "minimax"
        ? "Positions per move"
        : "Playouts per move";

  return (
    <div className="grid gap-4">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div className={CHIP_GROUP} role="radiogroup" aria-label="Search">
            {BOT_SEARCHES.map((search) => (
              <ToggleChip
                key={search}
                type="radio"
                name="bot-search"
                label={searchName(search)}
                checked={opponent.search === search}
                onChange={() => {
                  onChange(withSearch(opponent, search));
                }}
              />
            ))}
          </div>
          {net === null ? null : (
            <NetSelect
              net={net}
              describedBy={netNoteId}
              onChange={(chosen) => {
                onChange({ ...opponent, net: chosen });
              }}
            />
          )}
        </div>
        <p className={HINT}>{describeSearch(opponent.search)}</p>
        {net === null ? null : (
          <p id={netNoteId} className="mt-1 text-xs leading-relaxed text-ink-3">
            {engineNet(net).strength}
          </p>
        )}
      </div>

      <div>
        <div className={CHIP_GROUP} role="radiogroup" aria-label="Limit">
          {LIMIT_KINDS.map((choice) => (
            <ToggleChip
              key={choice.kind}
              type="radio"
              name="bot-limit"
              size="sm"
              label={choice.label}
              checked={opponent.limit.kind === choice.kind}
              onChange={() => {
                onChange(withLimitKind(opponent, choice.kind));
              }}
            />
          ))}
        </div>
      </div>

      <StepSlider
        label={limitLabel}
        note={
          opponent.limit.kind === "nodes"
            ? "Plays the same on any device."
            : "Searches further on a faster device."
        }
        index={index}
        maximum={stops.length - 1}
        visibleValue={formatLimit(opponent.search, opponent.limit)}
        accessibleValue={`${formatLimit(opponent.search, opponent.limit)}. ${MENACES[menace].name}: ${MENACES[menace].line}`}
        accent={MENACE_COLORS[menace]}
        halo={menace === MENACES.length - 1}
        footer={<MenaceReadout menace={menace} />}
        ends={[
          formatLimit(opponent.search, limitOf(opponent.limit.kind, lowest)),
          formatLimit(opponent.search, limitOf(opponent.limit.kind, highest)),
        ]}
        onChange={(next) => {
          const value = stops[next];
          if (value !== undefined) {
            onChange(withLimit(opponent, limitOf(opponent.limit.kind, value)));
          }
        }}
      />
    </div>
  );
}

/** Calm to alarming, as the bot gets harder to beat. */
const MENACE_COLORS: Readonly<Record<Menace, string>> = {
  0: "var(--tier-2)",
  1: "var(--tier-3)",
  2: "var(--tier-4)",
  3: "var(--tier-5)",
  4: "var(--tier-5)",
};

/** How hard the bot is to beat: bars that fill and redden, a name and a line. */
function MenaceReadout({ menace }: { readonly menace: Menace }) {
  const named = MENACES[menace];
  const style = { "--menace": MENACE_COLORS[menace] } as CSSProperties;

  return (
    <p
      data-menace={menace}
      style={style}
      className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 border-t border-line pt-3 text-xs"
    >
      <span aria-hidden="true" className="flex h-3.5 items-end gap-[3px]">
        {MENACES.map((_, step) => (
          <span
            key={step}
            className={`w-1 rounded-full ${step <= menace ? "bg-(--menace)" : "bg-line"}`}
            style={{ height: `${String(40 + step * 15)}%` }}
          />
        ))}
      </span>
      {/* Mixed toward the ink, so the name reads in either theme. */}
      <span className="font-semibold text-[color-mix(in_srgb,var(--menace)_80%,var(--ink))]">
        {named.name}
      </span>
      <span className="text-ink-2">{named.line}</span>
    </p>
  );
}

/** Who gets the handicap, said from your side of the board, when you know your seat. */
function describeHandicap(seat: SeatChoice, variant: Variant): string | null {
  if (variant.handicapHalfPoints === 0 || seat === "random") {
    return null;
  }
  return seat === PLAYER_TWO ? "You get the handicap." : "The bot gets the handicap.";
}

/**
 * On a solved board the bot never errs, so the handicap alone says how a
 * game ends when you play perfectly too.
 */
function describePerfectPlay(seat: SeatChoice, variant: Variant): string {
  const solved = `The bot plays ${formatBoardSize(variant.boardSize)} perfectly.`;
  if (seat === "random") {
    return solved;
  }
  // Your lead over a draw when both sides play perfectly, in half-points.
  const usual = startingHandicap(variant.boardSize);
  const lead =
    seat === PLAYER_TWO ? variant.handicapHalfPoints - usual : usual - variant.handicapHalfPoints;
  if (lead === 0) {
    return `${solved} At this handicap, the best you can do is a draw.`;
  }
  return lead > 0
    ? `${solved} At this handicap, you can win by up to ${formatHalfPoints(lead)}.`
    : `${solved} At this handicap, you can't win.`;
}

function BotGamesCard({
  games,
  onRemove,
}: {
  readonly games: readonly BotGame[];
  readonly onRemove: (id: string) => void;
}) {
  return (
    <section className={CARD} aria-labelledby="bot-games-title">
      <h2 id="bot-games-title" className={CARD_TITLE}>
        Your games <span className="num text-xs font-normal text-ink-3">{games.length}</span>
      </h2>
      {games.length === 0 ? (
        <p className={NOTE}>Games you play are saved in this browser.</p>
      ) : (
        <ul className="grid">
          {games.map((game) => (
            <BotGameRow key={game.id} game={game} onRemove={onRemove} />
          ))}
        </ul>
      )}
    </section>
  );
}

const STARTED = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

function BotGameRow({
  game,
  onRemove,
}: {
  readonly game: BotGame;
  readonly onRemove: (id: string) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const outcome = game.outcome === null ? null : botGameOutcome(game.outcome);
  const result = outcome === null ? null : resultFor(outcome, game.humanSeat);
  const summary =
    outcome === null || result === null
      ? "In progress"
      : result === "drew"
        ? "Drew"
        : `${result === "won" ? "Won" : "Lost"} ${describeMargin(
            outcome,
            scoreBoard(botGamePosition(game).board),
            game.variant.handicapHalfPoints,
          )}`;

  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 border-t border-line py-3 first:border-t-0 first:pt-0">
      <div className="min-w-0">
        <p
          className={`text-sm font-semibold ${
            result === "won"
              ? "text-pen-1-text"
              : result === "lost"
                ? "text-pen-2-text"
                : "text-ink"
          }`}
        >
          {summary}
        </p>
        <p className="text-xs text-ink-3">
          {formatBoardSize(game.variant.boardSize)} · Player {game.humanSeat} ·{" "}
          {describeOpponent(game.opponent, game.variant.boardSize)}
          {game.timeControl.kind === "timed" ? ` · ${formatTimeControl(game.timeControl)}` : ""}
        </p>
        <p className="text-xs text-ink-3">
          <time dateTime={new Date(game.createdAt).toISOString()}>
            {STARTED.format(game.createdAt)}
          </time>
          {" · "}
          <span className="num">{game.moves.length}</span> moves
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {confirming ? (
          <>
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                onRemove(game.id);
              }}
            >
              Delete
            </Button>
            <Button
              variant="quiet"
              size="sm"
              onClick={() => {
                setConfirming(false);
              }}
            >
              Cancel
            </Button>
          </>
        ) : (
          <>
            <LinkButton
              to={game.outcome === null ? botGamePath(game.id) : botReviewPath(game.id)}
              variant="surface"
              size="sm"
            >
              {game.outcome === null ? "Resume" : "Review"}
            </LinkButton>
            <button
              type="button"
              aria-label={`Delete the game from ${STARTED.format(game.createdAt)}`}
              title="Delete"
              onClick={() => {
                setConfirming(true);
              }}
              className={`${ICON_BUTTON} ${ICON_BUTTON_IDLE}`}
            >
              <TrashIcon />
            </button>
          </>
        )}
      </div>
    </li>
  );
}

/** The form's fields for a saved clock. */
function fieldsOf(control: TimeControl): TimeControlFields {
  if (control.kind === "untimed") {
    return { ...DEFAULT_TIME_CONTROL_FIELDS, untimed: true };
  }
  const seconds = control.initialMs / 1_000;
  return {
    untimed: false,
    minutes: String(Math.floor(seconds / 60)),
    seconds: String(seconds % 60),
    increment: String(control.incrementMs / 1_000),
  };
}
