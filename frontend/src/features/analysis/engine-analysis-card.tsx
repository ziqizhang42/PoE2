import { useId, useMemo, type ReactNode } from "react";

import type { Player } from "@poe2/rules";

import { CARD, ICON_BUTTON, ICON_BUTTON_IDLE, ICON_BUTTON_OPEN } from "../../ui/classes.ts";
import { SettingsIcon } from "../../ui/icons.tsx";
import { AnalysisSettingsDialog } from "./analysis-settings-control.tsx";
import {
  formatAnalysisLimit,
  formatCandidateLines,
  gameAnalysisLimit,
  liveAnalysisLimit,
  SEARCH_LABELS,
  searchLines,
  searchNet,
  type EngineSettings,
} from "./analysis-settings.ts";
import { useSearchProgressStyle } from "../display-settings/display-settings-context.ts";
import { engineNet } from "./engine-nets.ts";
import type { SearchMotion } from "./search-motion.ts";
import { SEARCH_TONE, SearchProgressContext } from "./search-progress-context.ts";
import { SearchProgressEdge, SearchProgressLine } from "./search-progress.tsx";

export interface EngineAnalysisCardControls {
  readonly settings: EngineSettings;
  readonly settingsOpen: boolean;
  readonly toggle: ReactNode;
  readonly actions?: ReactNode;
  readonly status?: ReactNode;
  readonly onSettingsSave: (settings: EngineSettings) => void;
  readonly onSettingsOpenChange: (open: boolean) => void;
}

/** Shared Engine card, including its heading toggle, actions, and settings. */
export function EngineAnalysisCard({
  titleId,
  controls,
  motion = null,
  tone = 1,
  children,
}: {
  readonly titleId: string;
  readonly controls?: EngineAnalysisCardControls | undefined;
  /** The search under way, or how the last one ended, for the progress bar. */
  readonly motion?: SearchMotion | null;
  /** The side to move, whose colour the bar takes. */
  readonly tone?: Player;
  readonly children: ReactNode;
}) {
  const settingsId = useId();
  const style = useSearchProgressStyle();
  const progress = useMemo(() => ({ style, motion }), [style, motion]);

  return (
    <section className={`${CARD} relative ${SEARCH_TONE[tone]}`} aria-labelledby={titleId}>
      {style === "edge" ? <SearchProgressEdge motion={motion} /> : null}
      {/*
       * One row: the settings shown give way, cut short, before anything wraps.
       * With nothing under it, as with the engine off, it keeps no margin, so
       * it sits in the middle of the card.
       */}
      <div className="relative mb-3 flex items-center justify-between gap-3 font-display text-sm font-semibold text-ink [&:has(+div:empty)]:mb-0">
        <div className="flex shrink-0 items-center gap-2">
          <h2 id={titleId}>Engine</h2>
          {controls?.toggle}
        </div>
        {controls === undefined ? null : (
          <div className="flex min-w-0 items-center justify-end gap-2 font-sans font-normal">
            {controls.actions ?? null}
            <span className="hidden min-w-0 truncate text-xs text-ink-3 sm:inline">
              {searchSummary(controls.settings)}
            </span>
            <button
              type="button"
              aria-label="Engine settings"
              aria-expanded={controls.settingsOpen}
              aria-controls={settingsId}
              title={`Engine settings: ${settingsSummary(controls.settings)}`}
              onClick={() => {
                controls.onSettingsOpenChange(!controls.settingsOpen);
              }}
              className={`${ICON_BUTTON} ${controls.settingsOpen ? ICON_BUTTON_OPEN : ICON_BUTTON_IDLE}`}
            >
              <SettingsIcon />
            </button>
          </div>
        )}
        {style === "line" ? <SearchProgressLine motion={motion} /> : null}
      </div>

      {controls?.settingsOpen === true ? (
        <AnalysisSettingsDialog
          dialogId={settingsId}
          settings={controls.settings}
          onSave={(settings) => {
            controls.onSettingsSave(settings);
            controls.onSettingsOpenChange(false);
          }}
          onDismiss={() => {
            controls.onSettingsOpenChange(false);
          }}
        />
      ) : null}

      <SearchProgressContext value={progress}>
        {controls?.status}
        {children}
      </SearchProgressContext>
    </section>
  );
}

/** The search and its net, always both, as the card shows them: "MCTS · mcts4/g000". */
function searchSummary(settings: EngineSettings): string {
  const net = engineNet(searchNet(settings), settings.search);
  return `${SEARCH_LABELS[settings.search]} · ${net.label}`;
}

/** Every setting the card is searching with, for its settings button's title. */
function settingsSummary(settings: EngineSettings): string {
  const live = formatAnalysisLimit(liveAnalysisLimit(settings), "short", settings.search);
  const game = formatAnalysisLimit(gameAnalysisLimit(settings), "short", settings.search);
  return `${searchSummary(settings)} · ${formatCandidateLines(searchLines(settings))} · Live ${live} · Game ${game}/move`;
}
