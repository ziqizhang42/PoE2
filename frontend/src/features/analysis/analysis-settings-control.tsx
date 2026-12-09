import {
  threadSupport as browserThreadSupport,
  type NoThreadsCode,
  type ThreadSupport,
} from "@poe2/engine-wasm";
import { useId, useState, useSyncExternalStore, type CSSProperties } from "react";

import { Button } from "../../ui/button.tsx";
import { ICON_BUTTON, ICON_BUTTON_IDLE } from "../../ui/classes.ts";
import { RestartIcon } from "../../ui/icons.tsx";
import { Modal } from "../../ui/modal.tsx";
import { browserEngineClient, type BrowserEngineClient } from "./browser-engine-client.ts";
import {
  ANALYSIS_TIME_CHOICES,
  analysisTimeAt,
  analysisTimeIndex,
  CANDIDATE_COUNTS,
  engineMemoryMb,
  formatAnalysisTime,
  HASH_SIZES_MB,
  isCandidateCount,
  MAX_ANALYSIS_TIME_MS,
  type AnalysisTimeMs,
  type EngineSettings,
  type HashMb,
} from "./analysis-settings.ts";
import type { LoadedEngine } from "./engine-worker-protocol.ts";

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
          onSave(draft);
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
              <label htmlFor={candidateId} className="font-display text-sm font-semibold text-ink">
                Candidate lines
              </label>
              <p id={candidateDescriptionId} className="mt-1 text-xs leading-relaxed text-ink-3">
                Number of engine-ranked moves shown for the current position.
              </p>
            </div>
            <select
              id={candidateId}
              value={draft.candidateCount}
              aria-describedby={candidateDescriptionId}
              onChange={(event) => {
                const candidateCount = Number(event.currentTarget.value);
                if (isCandidateCount(candidateCount)) {
                  setDraft({ ...draft, candidateCount });
                }
              }}
              className="shrink-0 rounded-sm border border-line bg-surface px-3 py-2 text-sm font-semibold text-ink"
            >
              {CANDIDATE_COUNTS.map((count) => (
                <option key={count} value={count}>
                  {count} {count === 1 ? "line" : "lines"}
                </option>
              ))}
            </select>
          </section>
          <AnalysisTimeSlider
            label="Live analysis time"
            value={draft.liveAnalysisTimeMs}
            onChange={(liveAnalysisTimeMs) => {
              setDraft({ ...draft, liveAnalysisTimeMs });
            }}
          />
          <AnalysisTimeSlider
            label="Game analysis time per move"
            value={draft.gameAnalysisTimeMs}
            perMove
            onChange={(gameAnalysisTimeMs) => {
              setDraft({ ...draft, gameAnalysisTimeMs });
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
            note={`Memory the 7×7 search remembers positions in. A larger table helps only long searches. The engine takes ${formatMegabytes(engineMemoryMb(threads, draft.hashMb))} in all.`}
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
          Stops whatever the engine is working on and loads it afresh, freeing its memory. A search
          in progress starts over.
        </div>
      </div>
    </div>
  );
}

function AnalysisTimeSlider({
  label,
  value,
  perMove = false,
  onChange,
}: {
  readonly label: string;
  readonly value: AnalysisTimeMs;
  readonly perMove?: boolean;
  readonly onChange: (value: AnalysisTimeMs) => void;
}) {
  const visibleTime =
    value === MAX_ANALYSIS_TIME_MS ? formatAnalysisTime(value) : formatAnalysisTime(value, "short");

  return (
    <StepSlider
      label={label}
      index={analysisTimeIndex(value)}
      maximum={ANALYSIS_TIME_CHOICES.length - 1}
      visibleValue={`${visibleTime}${perMove ? " / move" : ""}`}
      accessibleValue={`${formatAnalysisTime(value)}${perMove ? " per move" : ""}`}
      ends={["1 sec", perMove ? "12 hours / move" : "12 hours"]}
      onChange={(index) => {
        onChange(analysisTimeAt(index));
      }}
    />
  );
}

const NO_THREADS_NOTES: Record<NoThreadsCode, string> = {
  not_cross_origin_isolated:
    "This page was served without the headers that let the engine start threads, so it searches on one.",
  no_shared_memory:
    "This browser cannot share memory between threads, so the engine searches on one.",
  no_webassembly_threads:
    "This browser cannot run the engine on threads, so the engine searches on one.",
  no_workers: "This browser cannot start the engine's threads, so the engine searches on one.",
  one_processor: "This device reports a single processor, so the engine searches on one thread.",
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
      note="Threads search each 7×7 position together, so more reach a depth sooner. The 3×3 and 5×5 boards always use one."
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
      text = `The browser would not start the engine's extra threads, so it is running on ${running}.`;
      break;
    case "out_of_memory":
      text = `The browser would not give the engine the memory asked for, so it is running on ${running}.`;
      break;
    case null:
      text = `The engine is running on ${running}.`;
      break;
  }
  return <p className="px-1 text-xs leading-relaxed text-ink-3">{text}</p>;
}

function StepSlider({
  label,
  note,
  index,
  maximum,
  visibleValue,
  accessibleValue,
  ends,
  onChange,
}: {
  readonly label: string;
  readonly note?: string;
  readonly index: number;
  readonly maximum: number;
  readonly visibleValue: string;
  readonly accessibleValue: string;
  readonly ends: readonly [string, string];
  readonly onChange: (index: number) => void;
}) {
  const inputId = useId();
  const noteId = useId();
  const sliderStyle = {
    "--slider-position": `${String((index / maximum) * 100)}%`,
  } as CSSProperties;

  return (
    <section className="rounded-md border border-line bg-sunken px-4 py-4 sm:px-5">
      <div className="flex items-baseline justify-between gap-4">
        <label htmlFor={inputId} className="font-display text-sm font-semibold text-ink">
          {label}
        </label>
        <output
          htmlFor={inputId}
          className="num shrink-0 rounded-full bg-surface px-2.5 py-1 text-xs font-semibold text-ink"
        >
          {visibleValue}
        </output>
      </div>
      {note === undefined ? null : (
        <p id={noteId} className="mt-1 text-xs leading-relaxed text-ink-3">
          {note}
        </p>
      )}
      <input
        id={inputId}
        type="range"
        min={0}
        max={maximum}
        step={1}
        value={index}
        aria-valuetext={accessibleValue}
        {...(note === undefined ? {} : { "aria-describedby": noteId })}
        style={sliderStyle}
        onChange={(event) => {
          onChange(event.currentTarget.valueAsNumber);
        }}
        className="settings-slider mt-4 w-full"
      />
      <div aria-hidden="true" className="mt-2 flex justify-between text-xs text-ink-3">
        <span>{ends[0]}</span>
        <span>{ends[1]}</span>
      </div>
    </section>
  );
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
