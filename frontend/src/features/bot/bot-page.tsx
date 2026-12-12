import { useState, useSyncExternalStore } from "react";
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
import { CARD, CARD_TITLE, EYEBROW, H_XL, HINT, NOTE, STACK, TWO_UP } from "../../ui/classes.ts";
import { StepSlider } from "../../ui/step-slider.tsx";
import { CHIP_GROUP, ToggleChip } from "../../ui/toggle-chip.tsx";
import { TimeControlFieldset } from "../lobby/time-control-field.tsx";
import {
  DEFAULT_TIME_CONTROL_FIELDS,
  parseTimeControl,
  type TimeControlField,
  type TimeControlFields,
} from "../lobby/time-control-form.ts";
import { describeMargin, resultFor } from "../outcome.ts";
import { formatTimeControl } from "../time-control.ts";
import { VariantPicker } from "../variant-fields.tsx";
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
  playsPerfectly,
  searchName,
  withLimitKind,
  withSearch,
  type BotOpponent,
} from "./bot-opponent.ts";

type SeatChoice = Player | "random";

const SEAT_CHOICES: readonly { readonly label: string; readonly seat: SeatChoice }[] = [
  { label: "Player 1", seat: PLAYER_ONE },
  { label: "Player 2", seat: PLAYER_TWO },
  { label: "Either", seat: "random" },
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
          <p className={EYEBROW}>Play the bot</p>
          <h1 className={H_XL}>A game against the engine</h1>
          <p className={NOTE}>
            The bot runs on this device and the game is kept in this browser, so nothing is sent to
            the server and no account is needed. Finished games open in the replay, with the
            engine&rsquo;s analysis.
          </p>
        </div>

        <section className={CARD} aria-labelledby="new-bot-game-title">
          <h2 id="new-bot-game-title" className={CARD_TITLE}>
            New game
          </h2>

          <fieldset className="border-0 p-0">
            <legend className="mb-2 text-sm font-medium text-ink">Which seat do you take?</legend>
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
            <p className={HINT}>
              {seat === "random"
                ? "A coin decides when the game starts. Player 1 moves first."
                : seat === PLAYER_ONE
                  ? "You move first."
                  : "The bot moves first."}
            </p>
          </fieldset>

          <fieldset className="mt-5 border-0 p-0">
            <legend className="mb-2 text-sm font-medium text-ink">
              Which board, and how big a head start?
            </legend>
            <VariantPicker idPrefix="bot" variant={variant} onChange={setVariant} />
            <p className={HINT}>{describeHeadStart(seat, variant)}</p>
          </fieldset>

          <fieldset className="mt-5 border-0 p-0">
            <legend className="mb-2 text-sm font-medium text-ink">How strong is the bot?</legend>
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
              Start the game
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
  const stops = limitStops(opponent.search, opponent.limit.kind);
  const index = Math.max(0, stops.indexOf(limitValue(opponent.limit)));
  const lowest = stops[0] ?? 0;
  const highest = stops.at(-1) ?? 0;
  const limitLabel =
    opponent.limit.kind === "time"
      ? "Time for each move"
      : opponent.search === "minimax"
        ? "Positions searched for each move"
        : "Simulations run for each move";

  return (
    <div className="grid gap-4">
      <div>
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
        <p className={HINT}>{describeSearch(opponent.search)}</p>
      </div>

      <div>
        <div className={CHIP_GROUP} role="radiogroup" aria-label="What stops each search">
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
            ? "A node limit plays the same on every device. More is stronger, and slower."
            : "A time limit plays stronger on a faster device."
        }
        index={index}
        maximum={stops.length - 1}
        visibleValue={formatLimit(opponent.search, opponent.limit)}
        accessibleValue={formatLimit(opponent.search, opponent.limit)}
        ends={[
          formatLimit(opponent.search, limitOf(opponent.limit.kind, lowest)),
          formatLimit(opponent.search, limitOf(opponent.limit.kind, highest)),
        ]}
        onChange={(next) => {
          const value = stops[next];
          if (value !== undefined) {
            onChange({ search: opponent.search, limit: limitOf(opponent.limit.kind, value) });
          }
        }}
      />
    </div>
  );
}

/** Who starts ahead, said from your side of the board. */
function describeHeadStart(seat: SeatChoice, variant: Variant): string {
  const points = formatHalfPoints(variant.handicapHalfPoints);
  const unit = variant.handicapHalfPoints === 2 ? "point" : "points";
  if (variant.handicapHalfPoints === 0) {
    return "Neither of you starts ahead.";
  }
  if (seat === "random") {
    return `Player 2 starts ${points} ${unit} ahead, whichever of you that is.`;
  }
  return seat === PLAYER_TWO
    ? `You start ${points} ${unit} ahead.`
    : `The bot starts ${points} ${unit} ahead.`;
}

/**
 * On a solved board the bot never errs, so the head start alone says how a
 * game ends when you play perfectly too.
 */
function describePerfectPlay(seat: SeatChoice, variant: Variant): string {
  const solved = `The engine has solved ${formatBoardSize(variant.boardSize)}, so the bot plays every move perfectly.`;
  const usual = startingHandicap(variant.boardSize);
  if (seat === "random") {
    return `${solved} At the usual head start, a perfect game is a draw; away from it, the side it favors depends on your seat.`;
  }
  // Your lead over a draw when both sides play perfectly, in half-points.
  const lead =
    seat === PLAYER_TWO ? variant.handicapHalfPoints - usual : usual - variant.handicapHalfPoints;
  if (lead === 0) {
    return `${solved} At this head start a perfect game is a draw, so a draw is the best you can do.`;
  }
  const by = formatHalfPoints(Math.abs(lead));
  return lead > 0
    ? `${solved} At this head start a perfect game is yours by ${by}, so you can win.`
    : `${solved} At this head start a perfect game is the bot's by ${by}, so you cannot win. Change the head start to give yourself a chance.`;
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
        Your games against the bot{" "}
        <span className="num text-xs font-normal text-ink-3">{games.length} kept</span>
      </h2>
      {games.length === 0 ? (
        <p className={NOTE}>
          None yet. Games are kept in this browser only, so another browser or device will not have
          them.
        </p>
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
      ? "In play"
      : result === "drew"
        ? "Drew"
        : `${result === "won" ? "Won" : "Lost"} ${describeMargin(
            outcome,
            scoreBoard(botGamePosition(game).board),
            game.variant.handicapHalfPoints,
          )}`;

  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line py-3 first:border-t-0 first:pt-0">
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
          {formatBoardSize(game.variant.boardSize)}, Player {game.humanSeat},{" "}
          {describeOpponent(game.opponent, game.variant.boardSize)}
          {game.timeControl.kind === "timed" ? `, ${formatTimeControl(game.timeControl)}` : ""}
        </p>
        <p className="text-xs text-ink-3">
          <time dateTime={new Date(game.createdAt).toISOString()}>
            {STARTED.format(game.createdAt)}
          </time>
          {", "}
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
              Yes, forget it
            </Button>
            <Button
              variant="quiet"
              size="sm"
              onClick={() => {
                setConfirming(false);
              }}
            >
              Keep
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
            <Button
              variant="quiet"
              size="sm"
              aria-label={`Forget the game started ${STARTED.format(game.createdAt)}`}
              onClick={() => {
                setConfirming(true);
              }}
            >
              Forget
            </Button>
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
