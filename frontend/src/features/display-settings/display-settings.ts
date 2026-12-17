import {
  CANDIDATE_MARKS,
  DEFAULT_CANDIDATE_MARKS,
  type CandidateMarks,
} from "../../board/engine-candidate.ts";
import {
  DEFAULT_HALF_POINT_STYLE,
  HALF_POINT_STYLES,
  type HalfPointStyle,
} from "../../board/half-points.ts";
import {
  DEFAULT_TIMELINE_LOOK,
  TIMELINE_CHARTS,
  type TimelineChart,
  type TimelineLook,
} from "../../board/timeline-chart.ts";
import { localKeyValueStore, type KeyValueStore } from "../../theme/theme.ts";
import {
  DEFAULT_SEARCH_PROGRESS_STYLE,
  SEARCH_PROGRESS_STYLES,
  type SearchProgressStyle,
} from "../analysis/search-motion.ts";

export const DISPLAY_SETTINGS_STORAGE_KEY = "poe2-display-settings";

/** How the pages look, chosen in the settings menu and kept in this browser. */
export interface DisplaySettings {
  /** Whether a board to play on fills its column, as tall as the window allows, rather than stopping at 560px. */
  readonly largeBoard: boolean;
  /** Show gains on every empty square instead of only on hover or focus. */
  readonly showAllGains: boolean;
  /** Whether the exponent ladder shows under the board. */
  readonly exponentLadder: boolean;
  /** How the strip of leads or evaluations under the board draws each move. */
  readonly timelineChart: TimelineChart;
  /** Whether that strip shows its scale's numbers. */
  readonly timelineAxis: boolean;
  /** Whether faint lines cross the strip at the scale's numbers. */
  readonly timelineGridlines: boolean;
  /** How the engine's candidate moves are marked on an analysis board. */
  readonly candidateMarks: CandidateMarks;
  /** Whether a ghost piece shows its line's evaluation instead of its rank. */
  readonly candidateEvaluations: boolean;
  /** Whether half a point is written "5½" or "5.5". */
  readonly halfPoints: HalfPointStyle;
  /** How the Engine card shows a search under way. */
  readonly searchProgress: SearchProgressStyle;
}

export const DEFAULT_DISPLAY_SETTINGS: DisplaySettings = {
  largeBoard: false,
  showAllGains: false,
  exponentLadder: false,
  timelineChart: DEFAULT_TIMELINE_LOOK.chart,
  timelineAxis: DEFAULT_TIMELINE_LOOK.axis,
  timelineGridlines: DEFAULT_TIMELINE_LOOK.gridlines,
  candidateMarks: DEFAULT_CANDIDATE_MARKS,
  candidateEvaluations: false,
  halfPoints: DEFAULT_HALF_POINT_STYLE,
  searchProgress: DEFAULT_SEARCH_PROGRESS_STYLE,
};

/** How the strips under the board draw, from these settings. */
export function timelineLook(settings: DisplaySettings): TimelineLook {
  return {
    chart: settings.timelineChart,
    axis: settings.timelineAxis,
    gridlines: settings.timelineGridlines,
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
  const candidateMarks = CANDIDATE_MARKS.find((marks) => marks === stored["candidateMarks"]);
  const halfPoints = HALF_POINT_STYLES.find((style) => style === stored["halfPoints"]);
  const searchProgress = SEARCH_PROGRESS_STYLES.find((style) => style === stored["searchProgress"]);
  const switchAt = (key: keyof Switches): boolean => {
    const chosen = stored[key];
    return typeof chosen === "boolean" ? chosen : DEFAULT_DISPLAY_SETTINGS[key];
  };
  return {
    largeBoard: switchAt("largeBoard"),
    showAllGains: switchAt("showAllGains"),
    exponentLadder: switchAt("exponentLadder"),
    timelineChart: timelineChart ?? DEFAULT_DISPLAY_SETTINGS.timelineChart,
    timelineAxis: switchAt("timelineAxis"),
    timelineGridlines: switchAt("timelineGridlines"),
    candidateMarks: candidateMarks ?? DEFAULT_DISPLAY_SETTINGS.candidateMarks,
    candidateEvaluations: switchAt("candidateEvaluations"),
    halfPoints: halfPoints ?? DEFAULT_DISPLAY_SETTINGS.halfPoints,
    searchProgress: searchProgress ?? DEFAULT_DISPLAY_SETTINGS.searchProgress,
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
