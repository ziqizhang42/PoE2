import {
  threadSupport as browserThreadSupport,
  type NoThreadsCode,
  type Search,
  type ThreadSupport,
} from "@poe2/engine-wasm";
import { useId, useState, useSyncExternalStore } from "react";

import { Button } from "../../ui/button.tsx";
import { ICON_BUTTON, ICON_BUTTON_IDLE } from "../../ui/classes.ts";
import { RestartIcon } from "../../ui/icons.tsx";
import { Modal } from "../../ui/modal.tsx";
import { Select } from "../../ui/select.tsx";
import { StepSlider } from "../../ui/step-slider.tsx";
import { ToggleChip } from "../../ui/toggle-chip.tsx";
import { browserEngineClient, type BrowserEngineClient } from "./browser-engine-client.ts";
import {
  ANALYSIS_LIMIT_KINDS,
  ANALYSIS_NODE_CHOICES,
  ANALYSIS_SEARCHES,
  ANALYSIS_TIME_CHOICES,
  analysisLimit,
  analysisNodesAt,
  analysisNodesIndex,
  analysisTimeAt,
  analysisTimeIndex,
  CANDIDATE_COUNTS,
  engineMemoryMb,
  formatAnalysisLimit,
  formatAnalysisNodes,
  HASH_SIZES_MB,
  isCandidateCount,
  MAX_ANALYSIS_TIME_MS,
  searchNet,
  type AnalysisLimitKind,
  type AnalysisNodes,
  type AnalysisTimeMs,
  type EngineSettings,
  type HashMb,
  type ValuePerspective,
  VALUE_PERSPECTIVES,
} from "./analysis-settings.ts";
import { engineNet } from "./engine-nets.ts";
import type { LoadedEngine } from "./engine-worker-protocol.ts";
import { NetSelect } from "./net-select.tsx";

const CANDIDATE_OPTIONS = CANDIDATE_COUNTS.map((count) => ({
  value: String(count),
  label: `${String(count)} ${count === 1 ? "line" : "lines"}`,
}));

/** Where the dialog learns what the running engine really has. */
export type LoadedEngineSource = Pick<BrowserEngineClient, "loadedEngine" | "subscribe">;

export function AnalysisSettingsDialog({
  dialogId,
  settings,
  onSave,
  onDismiss,
  onRestart = () => {
    browserEngineClient.restart();
  },
  threadSupport,
  engine = browserEngineClient,
}: {
  readonly dialogId?: string;
  readonly settings: EngineSettings;
  readonly onSave: (settings: EngineSettings) => void;
  readonly onDismiss: () => void;
  readonly onRestart?: () => void;
  /** What this page allows; the browser's own answer when left out. */
  readonly threadSupport?: ThreadSupport;
  readonly engine?: LoadedEngineSource;
}) {
  const titleId = useId();
  const searchName = useId();
  const searchNoteId = useId();
  const netTitleId = useId();
  const netNoteId = useId();
  const perspectiveName = useId();
  const perspectiveNoteId = useId();
  const candidateId = useId();
  const candidateDescriptionId = useId();
  const [draft, setDraft] = useState(settings);
  const [support] = useState(() => threadSupport ?? browserThreadSupport());
  const loaded = useSyncExternalStore(engine.subscribe, engine.loadedEngine);
  // The engine takes no more than the browser allows, whatever was saved.
  const threads = Math.min(draft.threads, support.maxThreads);

  return (
    <Modal
      labelledBy={titleId}
      width="medium"
      panelClassName="max-h-[calc(100dvh-2rem)] overflow-y-auto"
      onDismiss={onDismiss}
      {...(dialogId === undefined ? {} : { panelId: dialogId })}
    >
      <form
        className="relative"
        onSubmit={(event) => {
          event.preventDefault();
          // A net no longer offered is saved as the strongest, which the engine loads for it.
          onSave({
            ...draft,
            net: engineNet(draft.net, "minimax").name,
            mctsNet: engineNet(draft.mctsNet, "mcts").name,
          });
        }}
      >
        <p className="mb-1 text-xs font-medium tracking-wide text-pen-2-text uppercase">
          Browser engine
        </p>
        <h2 id={titleId} className="font-display text-xl font-medium tracking-tight text-ink">
          Engine settings
        </h2>

        <div className="mt-6 grid gap-3">
          <section className="flex items-center justify-between gap-4 rounded-md border border-line bg-sunken px-4 py-4 sm:px-5">
            <div>
              <h3 className="font-display text-sm font-semibold text-ink">Search</h3>
              <p id={searchNoteId} className="mt-1 text-xs leading-relaxed text-ink-3">
                {SEARCH_NOTES[draft.search]}
              </p>
            </div>
            <div
              role="radiogroup"
              aria-label="Search"
              aria-describedby={searchNoteId}
              className="inline-flex shrink-0 gap-1 rounded-full border border-line bg-surface p-1"
            >
              {ANALYSIS_SEARCHES.map((search) => (
                <ToggleChip
                  key={search}
                  type="radio"
                  size="sm"
                  name={searchName}
                  label={SEARCH_LABELS[search]}
                  checked={draft.search === search}
                  onChange={() => {
                    setDraft({ ...draft, search });
                  }}
                />
              ))}
            </div>
          </section>
          {/* Each search has nets of its own, so the choice follows it. */}
          <section className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-line bg-sunken px-4 py-4 sm:px-5">
            <div className="min-w-[12rem] flex-1 basis-0">
              <h3 id={netTitleId} className="font-display text-sm font-semibold text-ink">
                Net
              </h3>
              <p id={netNoteId} className="mt-1 text-xs leading-relaxed text-ink-3">
                {engineNet(searchNet(draft), draft.search).strength}
              </p>
            </div>
            <NetSelect
              key={draft.search}
              search={draft.search}
              net={searchNet(draft)}
              labelledBy={netTitleId}
              describedBy={netNoteId}
              onChange={(net) => {
                setDraft(draft.search === "mcts" ? { ...draft, mctsNet: net } : { ...draft, net });
              }}
            />
          </section>
          <section className="flex items-center justify-between gap-4 rounded-md border border-line bg-sunken px-4 py-4 sm:px-5">
            <div>
              <h3 className="font-display text-sm font-semibold text-ink">Values for</h3>
              <p id={perspectiveNoteId} className="mt-1 text-xs leading-relaxed text-ink-3">
                {PERSPECTIVE_NOTES[draft.perspective]}
              </p>
            </div>
            <div
              role="radiogroup"
              aria-label="Values for"
              aria-describedby={perspectiveNoteId}
              className="inline-flex shrink-0 gap-1 rounded-full border border-line bg-surface p-1"
            >
              {VALUE_PERSPECTIVES.map((perspective) => (
                <ToggleChip
                  key={perspective}
                  type="radio"
                  size="sm"
                  name={perspectiveName}
                  label={PERSPECTIVE_LABELS[perspective]}
                  checked={draft.perspective === perspective}
                  onChange={() => {
                    setDraft({ ...draft, perspective });
                  }}
                />
              ))}
            </div>
          </section>
          <section className="flex items-center justify-between gap-4 rounded-md border border-line bg-sunken px-4 py-4 sm:px-5">
            <div>
              <h3 id={candidateId} className="font-display text-sm font-semibold text-ink">
                Candidate lines
              </h3>
              <p id={candidateDescriptionId} className="mt-1 text-xs leading-relaxed text-ink-3">
                How many top moves to show.
              </p>
            </div>
            <Select
              value={String(draft.candidateCount)}
              options={CANDIDATE_OPTIONS}
              labelledBy={candidateId}
              describedBy={candidateDescriptionId}
              align="end"
              onChange={(value) => {
                const candidateCount = Number(value);
                if (isCandidateCount(candidateCount)) {
                  setDraft({ ...draft, candidateCount });
                }
              }}
            />
          </section>
          <AnalysisLimitSlider
            label="Live analysis"
            search={draft.search}
            kind={draft.liveAnalysisBy}
            timeMs={draft.liveAnalysisTimeMs}
            nodes={draft.liveAnalysisNodes}
            onKindChange={(liveAnalysisBy) => {
              setDraft({ ...draft, liveAnalysisBy });
            }}
            onTimeChange={(liveAnalysisTimeMs) => {
              setDraft({ ...draft, liveAnalysisTimeMs });
            }}
            onNodesChange={(liveAnalysisNodes) => {
              setDraft({ ...draft, liveAnalysisNodes });
            }}
          />
          <AnalysisLimitSlider
            label="Game analysis per move"
            search={draft.search}
            kind={draft.gameAnalysisBy}
            timeMs={draft.gameAnalysisTimeMs}
            nodes={draft.gameAnalysisNodes}
            perMove
            onKindChange={(gameAnalysisBy) => {
              setDraft({ ...draft, gameAnalysisBy });
            }}
            onTimeChange={(gameAnalysisTimeMs) => {
              setDraft({ ...draft, gameAnalysisTimeMs });
            }}
            onNodesChange={(gameAnalysisNodes) => {
              setDraft({ ...draft, gameAnalysisNodes });
            }}
          />
          <ThreadsSlider
            value={threads}
            support={support}
            onChange={(next) => {
              setDraft({ ...draft, threads: next });
            }}
          />
          <StepSlider
            label="Search table"
            note={`Bigger helps long searches. ${formatMegabytes(engineMemoryMb(threads, draft.hashMb, draft.search))} in total.`}
            index={HASH_SIZES_MB.indexOf(draft.hashMb)}
            maximum={HASH_SIZES_MB.length - 1}
            visibleValue={formatMegabytes(draft.hashMb)}
            accessibleValue={formatMegabytes(draft.hashMb, "long")}
            ends={[formatMegabytes(HASH_SIZES_MB[0]), formatMegabytes(MAX_HASH_MB)]}
            onChange={(index) => {
              setDraft({ ...draft, hashMb: hashMbAt(index) });
            }}
          />
          {loaded === null ? null : <LoadedEngineNote loaded={loaded} />}
        </div>

        {/* Drawn in the corner, but after the settings in tab order, so the
            dialog does not open with focus on it. */}
        <RestartEngineButton onRestart={onRestart} />

        <div className="mt-6 flex items-center justify-end gap-2 border-t border-line pt-4">
          <Button variant="quiet" onClick={onDismiss}>
            Cancel
          </Button>
          <Button variant="primary" type="submit">
            Save
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function RestartEngineButton({ onRestart }: { readonly onRestart: () => void }) {
  const tooltipId = useId();
  const [restarted, setRestarted] = useState(false);

  return (
    <div className="absolute top-0 right-0 flex items-center gap-2">
      <p role="status" className="text-xs text-ink-3">
        {restarted ? "Restarted" : ""}
      </p>
      <div className="group relative">
        <button
          type="button"
          aria-label="Restart engine"
          aria-describedby={tooltipId}
          onClick={() => {
            onRestart();
            setRestarted(true);
          }}
          className={`${ICON_BUTTON} ${ICON_BUTTON_IDLE}`}
        >
          <RestartIcon />
        </button>
        <div
          id={tooltipId}
          role="tooltip"
          className="pointer-events-none invisible absolute top-full right-0 z-10 mt-2 w-64 rounded-md border border-line bg-surface px-3.5 py-3 text-xs leading-relaxed text-ink-2 opacity-0 shadow-lift-2 transition-opacity duration-150 group-hover:visible group-hover:opacity-100 group-has-[:focus-visible]:visible group-has-[:focus-visible]:opacity-100"
        >
          <span className="mb-0.5 block font-semibold text-ink">Restart engine</span>
          Reloads the engine and frees its memory.
        </div>
      </div>
    </div>
  );
}

const SEARCH_LABELS: Record<Search, string> = { minimax: "Minimax", mcts: "MCTS" };

const SEARCH_NOTES: Record<Search, string> = {
  minimax:
    "Looks ahead through every reply, judges where each line ends with a net, and values a move by the points it wins.",
  mcts: "Looks deepest at the likeliest moves and values a move by how often it wins.",
};

const PERSPECTIVE_LABELS: Record<ValuePerspective, string> = {
  playerOne: "Player 1",
  sideToMove: "Side to move",
};

const PERSPECTIVE_NOTES: Record<ValuePerspective, string> = {
  playerOne: "Numbers are Player 1's lead or chance to win.",
  sideToMove: "Numbers are the lead or chance to win of the player about to move.",
};

const FIRST_NODES: AnalysisNodes = ANALYSIS_NODE_CHOICES[0];
const LAST_NODES: AnalysisNodes = ANALYSIS_NODE_CHOICES[ANALYSIS_NODE_CHOICES.length - 1]!;

/** A search's limit: a time or a node count, each with its own stops. */
function AnalysisLimitSlider({
  label,
  search,
  kind,
  timeMs,
  nodes,
  perMove = false,
  onKindChange,
  onTimeChange,
  onNodesChange,
}: {
  readonly label: string;
  readonly search: Search;
  readonly kind: AnalysisLimitKind;
  readonly timeMs: AnalysisTimeMs;
  readonly nodes: AnalysisNodes;
  readonly perMove?: boolean;
  readonly onKindChange: (kind: AnalysisLimitKind) => void;
  readonly onTimeChange: (timeMs: AnalysisTimeMs) => void;
  readonly onNodesChange: (nodes: AnalysisNodes) => void;
}) {
  const kindName = useId();
  const limit = analysisLimit(kind, timeMs, nodes);
  const short =
    limit.kind === "time" && limit.timeMs === MAX_ANALYSIS_TIME_MS
      ? formatAnalysisLimit(limit)
      : formatAnalysisLimit(limit, "short", search);
  const visible = (text: string) => `${text}${perMove ? " / move" : ""}`;
  const byTime = kind === "time";

  return (
    <StepSlider
      label={label}
      control={
        <div
          role="radiogroup"
          aria-label={`${label} limit`}
          className="inline-flex gap-1 rounded-full border border-line bg-surface p-1"
        >
          {ANALYSIS_LIMIT_KINDS.map((choice) => (
            <ToggleChip
              key={choice}
              type="radio"
              size="sm"
              name={kindName}
              label={choice === "time" ? "Time" : search === "mcts" ? "Simulations" : "Nodes"}
              checked={kind === choice}
              onChange={() => {
                onKindChange(choice);
              }}
            />
          ))}
        </div>
      }
      {...(byTime || search === "mcts" ? {} : { note: "Searches on one thread." })}
      index={byTime ? analysisTimeIndex(timeMs) : analysisNodesIndex(nodes)}
      maximum={(byTime ? ANALYSIS_TIME_CHOICES : ANALYSIS_NODE_CHOICES).length - 1}
      visibleValue={visible(short)}
      accessibleValue={`${formatAnalysisLimit(limit, "long", search)}${perMove ? " per move" : ""}`}
      ends={
        byTime
          ? ["1 sec", visible("12 hours")]
          : [
              formatAnalysisNodes(FIRST_NODES, "short", search),
              visible(formatAnalysisNodes(LAST_NODES, "short", search)),
            ]
      }
      onChange={(index) => {
        if (byTime) {
          onTimeChange(analysisTimeAt(index));
        } else {
          onNodesChange(analysisNodesAt(index));
        }
      }}
    />
  );
}

const NO_THREADS_NOTES: Record<NoThreadsCode, string> = {
  not_cross_origin_isolated: "This page can't run the engine on more than one thread.",
  no_shared_memory: "This browser can't run the engine on more than one thread.",
  no_webassembly_threads: "This browser can't run the engine on more than one thread.",
  no_workers: "This browser can't run the engine on more than one thread.",
  one_processor: "This device has one processor.",
};

function ThreadsSlider({
  value,
  support,
  onChange,
}: {
  readonly value: number;
  readonly support: ThreadSupport;
  readonly onChange: (threads: number) => void;
}) {
  const label = "Threads";
  const max = support.maxThreads;
  if (support.code !== undefined || max < 2) {
    return (
      <section className="rounded-md border border-line bg-sunken px-4 py-4 sm:px-5">
        <div className="flex items-baseline justify-between gap-4">
          <h3 className="font-display text-sm font-semibold text-ink">{label}</h3>
          <span className="num shrink-0 rounded-full bg-surface px-2.5 py-1 text-xs font-semibold text-ink">
            1 thread
          </span>
        </div>
        <p className="mt-1 text-xs leading-relaxed text-ink-3">
          {NO_THREADS_NOTES[support.code ?? "one_processor"]}
        </p>
      </section>
    );
  }

  return (
    <StepSlider
      label={label}
      note="More threads search 7×7 faster. 3×3 and 5×5 always use one."
      index={value - 1}
      maximum={max - 1}
      visibleValue={formatThreads(value)}
      accessibleValue={formatThreads(value)}
      ends={["1", String(max)]}
      onChange={(index) => {
        onChange(index + 1);
      }}
    />
  );
}

/** What the 7×7 engine got for the saved settings, and why when it is less than they ask. */
function LoadedEngineNote({ loaded }: { readonly loaded: LoadedEngine }) {
  const running = `${formatThreads(loaded.threads)} with a ${formatMegabytes(loaded.hashMb)} table`;
  let text: string;
  switch (loaded.fallback) {
    case "threads_failed":
      text = `The browser wouldn't start more threads, so the engine is running on ${running}.`;
      break;
    case "out_of_memory":
      text = `The browser wouldn't give it that much memory, so the engine is running on ${running}.`;
      break;
    case null:
      text = `The engine is running on ${running}.`;
      break;
  }
  return <p className="px-1 text-xs leading-relaxed text-ink-3">{text}</p>;
}

const MAX_HASH_MB: HashMb = HASH_SIZES_MB[HASH_SIZES_MB.length - 1]!;

function hashMbAt(index: number): HashMb {
  const bounded = Math.max(0, Math.min(HASH_SIZES_MB.length - 1, Math.round(index)));
  return HASH_SIZES_MB[bounded]!;
}

function formatThreads(threads: number): string {
  return `${String(threads)} ${threads === 1 ? "thread" : "threads"}`;
}

/** The engine counts in MiB; people read MB, and a gigabyte as such. */
function formatMegabytes(megabytes: number, style: "short" | "long" = "short"): string {
  if (megabytes >= 1024 && megabytes % 1024 === 0) {
    const gigabytes = String(megabytes / 1024);
    return style === "long"
      ? `${gigabytes} ${megabytes === 1024 ? "gigabyte" : "gigabytes"}`
      : `${gigabytes} GB`;
  }
  const count = WHOLE_NUMBER.format(megabytes);
  return style === "long"
    ? `${count} ${megabytes === 1 ? "megabyte" : "megabytes"}`
    : `${count} MB`;
}

const WHOLE_NUMBER = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });
