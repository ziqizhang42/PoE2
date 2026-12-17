import { useId, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { CANDIDATE_MARKS, type CandidateMarks } from "../board/engine-candidate.ts";
import { HALF_POINT_STYLES, type HalfPointStyle } from "../board/half-points.ts";
import { TIMELINE_CHARTS, type TimelineChart } from "../board/timeline-chart.ts";
import {
  SEARCH_PROGRESS_STYLES,
  type SearchProgressStyle,
} from "../features/analysis/search-motion.ts";
import { SearchProgressPreview } from "../features/analysis/search-progress.tsx";
import { useBoardMarks } from "../features/board-marks/board-marks-context.ts";
import { useDisplaySettings } from "../features/display-settings/display-settings-context.ts";
import { Button } from "../ui/button.tsx";
import {
  DIALOG_SECTION,
  DIALOG_SECTION_NOTE,
  DIALOG_SECTION_TITLE,
  ICON_BUTTON,
  ICON_BUTTON_IDLE,
  ICON_BUTTON_OPEN,
} from "../ui/classes.ts";
import { GearIcon } from "../ui/icons.tsx";
import { Modal } from "../ui/modal.tsx";
import { Switch } from "../ui/switch.tsx";
import { ToggleChip } from "../ui/toggle-chip.tsx";

/** The gear in the top bar, and the dialog of display settings it opens. */
export function SettingsMenu() {
  const [open, setOpen] = useState(false);
  const dialogId = useId();

  return (
    <>
      <button
        type="button"
        aria-label="Settings"
        aria-expanded={open}
        aria-controls={dialogId}
        title="Settings"
        onClick={() => {
          setOpen(!open);
        }}
        className={`${ICON_BUTTON} ${open ? ICON_BUTTON_OPEN : ICON_BUTTON_IDLE}`}
      >
        <GearIcon />
      </button>
      {/* The top bar's backdrop blur would hold a fixed overlay inside the
          bar, so the dialog is drawn at the end of the document instead. */}
      {open
        ? createPortal(
            <SettingsDialog
              dialogId={dialogId}
              onDismiss={() => {
                setOpen(false);
              }}
            />,
            document.body,
          )
        : null}
    </>
  );
}

const CHART_LABELS: Record<TimelineChart, string> = { bars: "Bars", line: "Line" };
const CANDIDATE_MARK_LABELS: Record<CandidateMarks, string> = {
  corner: "Corner",
  ghost: "Ghost piece",
};

const SEARCH_PROGRESS_LABELS: Record<SearchProgressStyle, string> = {
  line: "Line",
  edge: "Edge",
  ring: "Ring",
  off: "Off",
};

const HALF_POINT_LABELS: Record<HalfPointStyle, string> = {
  fraction: "5½",
  decimal: "5.5",
};

/** Each change takes effect at once and is kept in this browser. */
function SettingsDialog({
  dialogId,
  onDismiss,
}: {
  readonly dialogId: string;
  readonly onDismiss: () => void;
}) {
  const titleId = useId();
  const chartName = useId();
  const candidateName = useId();
  const halfPointsName = useId();
  const searchProgressName = useId();
  const { chosen: marks, setRunValues, setSquareGains } = useBoardMarks();
  const { settings, change } = useDisplaySettings();

  return (
    <Modal
      labelledBy={titleId}
      panelId={dialogId}
      width="medium"
      panelClassName="thin-scroll max-h-[calc(100dvh-2rem)] overflow-y-auto"
      onDismiss={onDismiss}
    >
      <p className="mb-1 text-xs font-medium tracking-wide text-pen-2-text uppercase">Display</p>
      <h2 id={titleId} className="font-display text-xl font-medium tracking-tight text-ink">
        Settings
      </h2>

      <div className="mt-6 grid gap-3">
        <SettingsSection
          title="Board hints"
          note={
            marks.squareGains && !settings.showAllGains
              ? "Off in rated games. Hover over a square or focus it with the keyboard to see its gain."
              : "Off in rated games."
          }
        >
          <Switch label="Run values" checked={marks.runValues} onChange={setRunValues} />
          <Switch label="Square gains" checked={marks.squareGains} onChange={setSquareGains} />
          {marks.squareGains ? (
            <Switch
              label="Show all gains"
              checked={settings.showAllGains}
              onChange={(showAllGains) => change({ showAllGains })}
            />
          ) : null}
        </SettingsSection>

        <SettingsSection title="Large board" note="Fills its column, as tall as the window allows.">
          <Switch
            accessibleLabel="Large board"
            checked={settings.largeBoard}
            onChange={(largeBoard) => {
              change({ largeBoard });
            }}
          />
        </SettingsSection>

        <SettingsSection title="Half points" note="How scores, leads and handicaps write a half.">
          <div
            role="radiogroup"
            aria-label="Half points"
            className="inline-flex gap-1 rounded-full border border-line bg-surface p-1"
          >
            {HALF_POINT_STYLES.map((halfPoints) => (
              <ToggleChip
                key={halfPoints}
                type="radio"
                size="sm"
                name={halfPointsName}
                label={HALF_POINT_LABELS[halfPoints]}
                checked={settings.halfPoints === halfPoints}
                onChange={() => {
                  change({ halfPoints });
                }}
              />
            ))}
          </div>
        </SettingsSection>

        <SettingsSection title="Evaluation chart">
          <div
            role="radiogroup"
            aria-label="Evaluation chart"
            className="inline-flex gap-1 rounded-full border border-line bg-surface p-1"
          >
            {TIMELINE_CHARTS.map((chart) => (
              <ToggleChip
                key={chart}
                type="radio"
                size="sm"
                name={chartName}
                label={CHART_LABELS[chart]}
                checked={settings.timelineChart === chart}
                onChange={() => {
                  change({ timelineChart: chart });
                }}
              />
            ))}
          </div>
          <Switch
            label="Y-axis"
            accessibleLabel="Evaluation y-axis"
            checked={settings.timelineAxis}
            onChange={(timelineAxis) => {
              change({ timelineAxis });
            }}
          />
          <Switch
            label="Grid lines"
            accessibleLabel="Evaluation grid lines"
            checked={settings.timelineGridlines}
            onChange={(timelineGridlines) => {
              change({ timelineGridlines });
            }}
          />
        </SettingsSection>

        <SettingsSection title="Engine moves">
          <div
            role="radiogroup"
            aria-label="Engine moves"
            className="inline-flex gap-1 rounded-full border border-line bg-surface p-1"
          >
            {CANDIDATE_MARKS.map((candidateMarks) => (
              <ToggleChip
                key={candidateMarks}
                type="radio"
                size="sm"
                name={candidateName}
                label={CANDIDATE_MARK_LABELS[candidateMarks]}
                checked={settings.candidateMarks === candidateMarks}
                onChange={() => {
                  change({ candidateMarks });
                }}
              />
            ))}
          </div>
          {/* A corner badge has no room for an evaluation. */}
          {settings.candidateMarks === "ghost" ? (
            <Switch
              label="Evaluations"
              accessibleLabel="Engine move evaluations"
              checked={settings.candidateEvaluations}
              onChange={(candidateEvaluations) => {
                change({ candidateEvaluations });
              }}
            />
          ) : null}
        </SettingsSection>

        <SettingsSection title="Search progress" note="How the Engine card shows a search running.">
          <div
            role="radiogroup"
            aria-label="Search progress"
            className="inline-flex gap-1 self-end rounded-full border border-line bg-surface p-1"
          >
            {SEARCH_PROGRESS_STYLES.map((searchProgress) => (
              <ToggleChip
                key={searchProgress}
                type="radio"
                size="sm"
                name={searchProgressName}
                label={SEARCH_PROGRESS_LABELS[searchProgress]}
                checked={settings.searchProgress === searchProgress}
                onChange={() => {
                  change({ searchProgress });
                }}
              />
            ))}
          </div>
          {settings.searchProgress === "off" ? null : (
            // Each style runs a pretend search over and over to show itself.
            <SearchProgressPreview key={settings.searchProgress} style={settings.searchProgress} />
          )}
        </SettingsSection>

        <SettingsSection title="Exponent ladder">
          <Switch
            label="Show"
            accessibleLabel="Exponent ladder"
            checked={settings.exponentLadder}
            onChange={(exponentLadder) => {
              change({ exponentLadder });
            }}
          />
        </SettingsSection>
      </div>

      <div className="mt-6 flex justify-end border-t border-line pt-4">
        <Button variant="primary" onClick={onDismiss}>
          Done
        </Button>
      </div>
    </Modal>
  );
}

function SettingsSection({
  title,
  note,
  children,
}: {
  readonly title: string;
  readonly note?: string;
  readonly children: ReactNode;
}) {
  const titleId = useId();

  return (
    <section
      aria-labelledby={titleId}
      className={`${DIALOG_SECTION} flex flex-wrap items-center justify-between gap-x-6 gap-y-4`}
    >
      <div className="min-w-[12rem] flex-1 basis-0">
        <h3 id={titleId} className={DIALOG_SECTION_TITLE}>
          {title}
        </h3>
        {note === undefined ? null : <p className={DIALOG_SECTION_NOTE}>{note}</p>}
      </div>
      <div className="flex shrink-0 flex-col gap-3">{children}</div>
    </section>
  );
}
