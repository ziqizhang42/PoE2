import { TIMELINE_CHARTS, type TimelineChart } from "../../board/timeline-chart.ts";
import { localKeyValueStore, type KeyValueStore } from "../../theme/theme.ts";

export const DISPLAY_SETTINGS_STORAGE_KEY = "poe2-display-settings";

/** How the pages look, chosen in the settings menu and kept in this browser. */
export interface DisplaySettings {
  /** Whether the exponent ladder shows under the board. */
  readonly exponentLadder: boolean;
  /** How the strip of leads or evaluations under the board draws each move. */
  readonly timelineChart: TimelineChart;
}

export const DEFAULT_DISPLAY_SETTINGS: DisplaySettings = {
  exponentLadder: false,
  timelineChart: "line",
};

export interface DisplaySettingsStorage {
  read(): DisplaySettings | null;
  write(settings: DisplaySettings): void;
}

/** Each setting is read on its own, so one that is missing or unreadable keeps its default. */
function readSettings(value: unknown): DisplaySettings | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  const stored = value as Record<string, unknown>;
  const exponentLadder = stored["exponentLadder"];
  const timelineChart = TIMELINE_CHARTS.find((chart) => chart === stored["timelineChart"]);
  return {
    exponentLadder:
      typeof exponentLadder === "boolean"
        ? exponentLadder
        : DEFAULT_DISPLAY_SETTINGS.exponentLadder,
    timelineChart: timelineChart ?? DEFAULT_DISPLAY_SETTINGS.timelineChart,
  };
}

export function browserDisplaySettingsStorage(
  store: KeyValueStore | null = localKeyValueStore(),
): DisplaySettingsStorage {
  return {
    read() {
      if (store === null) {
        return null;
      }

      try {
        const raw = store.getItem(DISPLAY_SETTINGS_STORAGE_KEY);
        return raw === null ? null : readSettings(JSON.parse(raw));
      } catch {
        return null;
      }
    },
    write(settings) {
      if (store === null) {
        return;
      }

      try {
        store.setItem(DISPLAY_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
      } catch {}
    },
  };
}
