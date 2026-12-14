import { useId, useMemo, type ReactNode } from "react";

import type { Player } from "@poe2/rules";

import { CARD, ICON_BUTTON, ICON_BUTTON_IDLE, ICON_BUTTON_OPEN } from "../../ui/classes.ts";
import { SettingsIcon } from "../../ui/icons.tsx";
import { AnalysisSettingsDialog } from "./analysis-settings-control.tsx";
import {
  formatAnalysisLimit,
  gameAnalysisLimit,
  liveAnalysisLimit,
  searchNet,
  type EngineSettings,
} from "./analysis-settings.ts";
import { useSearchProgressStyle } from "../display-settings/display-settings-context.ts";
import { defaultNet, engineNet } from "./engine-nets.ts";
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
      <div className="relative mb-3 flex flex-wrap items-center justify-between gap-3 font-display text-sm font-semibold text-ink">
        <div className="flex items-center gap-2">
          <h2 id={titleId}>Engine</h2>
          {controls?.toggle}
        </div>
        {controls === undefined ? null : (
          <div className="flex flex-wrap items-center justify-end gap-2 font-sans font-normal">
            {controls.actions ?? null}
            <span className="hidden text-xs text-ink-3 sm:inline">
              {settingsSummary(controls.settings)}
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

function settingsSummary(settings: EngineSettings): string {
  const live = formatAnalysisLimit(liveAnalysisLimit(settings), "short", settings.search);
  const game = formatAnalysisLimit(gameAnalysisLimit(settings), "short", settings.search);
  // Minimax is the usual search and each search's strongest net its usual net, so only others are named.
  const net = engineNet(searchNet(settings), settings.search);
  const search = [
    ...(settings.search === "mcts" ? ["MCTS"] : []),
    ...(net.name === defaultNet(settings.search) ? [] : [net.label]),
  ]
    .map((part) => `${part} · `)
    .join("");
  return `${search}${String(settings.candidateCount)} ${settings.candidateCount === 1 ? "line" : "lines"} · Live ${live} · Game ${game}/move`;
}
