import { useId, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { TIMELINE_CHARTS, type TimelineChart } from "../board/timeline-chart.ts";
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
  const { chosen: marks, setRunValues, setSquareGains } = useBoardMarks();
  const { settings, change } = useDisplaySettings();

  return (
    <Modal
      labelledBy={titleId}
      panelId={dialogId}
      width="medium"
      panelClassName="max-h-[calc(100dvh-2rem)] overflow-y-auto"
      onDismiss={onDismiss}
    >
      <p className="mb-1 text-xs font-medium tracking-wide text-pen-2-text uppercase">
        Saved in this browser
      </p>
      <h2 id={titleId} className="font-display text-xl font-medium tracking-tight text-ink">
        Settings
      </h2>

      <div className="mt-6 grid gap-3">
        <SettingsSection
          title="What the board draws"
          note="Rated games show neither, whatever is chosen here."
        >
          <Switch label="Run values" checked={marks.runValues} onChange={setRunValues} />
          <Switch label="Square gains" checked={marks.squareGains} onChange={setSquareGains} />
        </SettingsSection>

        <SettingsSection
          title="Timeline under the board"
          note="Each move's lead or engine evaluation, as a line or as bars, on a scale in points that fits the largest. Dots mark every move on the line."
        >
          <div
            role="radiogroup"
            aria-label="Timeline under the board"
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
            accessibleLabel="Timeline y-axis"
            checked={settings.timelineAxis}
            onChange={(timelineAxis) => {
              change({ timelineAxis });
            }}
          />
          <Switch
            label="Grid lines"
            accessibleLabel="Timeline grid lines"
            checked={settings.timelineGridlines}
            onChange={(timelineGridlines) => {
              change({ timelineGridlines });
            }}
          />
          <Switch
            label="Dots"
            accessibleLabel="Timeline dots"
            checked={settings.timelineDots}
            disabled={settings.timelineChart !== "line"}
            onChange={(timelineDots) => {
              change({ timelineDots });
            }}
          />
        </SettingsSection>

        <SettingsSection
          title="Exponent ladder"
          note="The table under the board that counts each player's runs by length."
        >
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
  readonly note: string;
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
        <p className={DIALOG_SECTION_NOTE}>{note}</p>
      </div>
      <div className="flex shrink-0 flex-col gap-3">{children}</div>
    </section>
  );
}
