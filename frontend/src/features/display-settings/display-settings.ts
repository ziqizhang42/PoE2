import {
  DEFAULT_TIMELINE_LOOK,
  TIMELINE_CHARTS,
  type TimelineChart,
  type TimelineLook,
} from "../../board/timeline-chart.ts";
import { localKeyValueStore, type KeyValueStore } from "../../theme/theme.ts";

export const DISPLAY_SETTINGS_STORAGE_KEY = "poe2-display-settings";

/** How the pages look, chosen in the settings menu and kept in this browser. */
export interface DisplaySettings {
  /** Whether the exponent ladder shows under the board. */
  readonly exponentLadder: boolean;
  /** How the strip of leads or evaluations under the board draws each move. */
  readonly timelineChart: TimelineChart;
  /** Whether that strip shows its scale's numbers. */
  readonly timelineAxis: boolean;
  /** Whether faint lines cross the strip at the scale's numbers. */
  readonly timelineGridlines: boolean;
  /** Whether the line has a dot at every move, not only the selected one. */
  readonly timelineDots: boolean;
}

export const DEFAULT_DISPLAY_SETTINGS: DisplaySettings = {
  exponentLadder: false,
  timelineChart: DEFAULT_TIMELINE_LOOK.chart,
  timelineAxis: DEFAULT_TIMELINE_LOOK.axis,
  timelineGridlines: DEFAULT_TIMELINE_LOOK.gridlines,
  timelineDots: DEFAULT_TIMELINE_LOOK.dots,
};

/** How the strips under the board draw, from these settings. */
export function timelineLook(settings: DisplaySettings): TimelineLook {
  return {
    chart: settings.timelineChart,
    axis: settings.timelineAxis,
    gridlines: settings.timelineGridlines,
    dots: settings.timelineDots,
  };
}

type Switches = {
  [Key in keyof DisplaySettings as DisplaySettings[Key] extends boolean ? Key : never]: boolean;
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
  const timelineChart = TIMELINE_CHARTS.find((chart) => chart === stored["timelineChart"]);
  const switchAt = (key: keyof Switches): boolean => {
    const chosen = stored[key];
    return typeof chosen === "boolean" ? chosen : DEFAULT_DISPLAY_SETTINGS[key];
  };
  return {
    exponentLadder: switchAt("exponentLadder"),
    timelineChart: timelineChart ?? DEFAULT_DISPLAY_SETTINGS.timelineChart,
    timelineAxis: switchAt("timelineAxis"),
    timelineGridlines: switchAt("timelineGridlines"),
    timelineDots: switchAt("timelineDots"),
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
