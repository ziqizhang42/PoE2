import { createContext, useContext } from "react";

import type { HalfPointStyle } from "../../board/half-points.ts";
import {
  DEFAULT_SEARCH_PROGRESS_STYLE,
  type SearchProgressStyle,
} from "../analysis/search-motion.ts";
import type { DisplaySettings } from "./display-settings.ts";

export interface DisplaySettingsControl {
  readonly settings: DisplaySettings;
  change: (changes: Partial<DisplaySettings>) => void;
}

export const DisplaySettingsContext = createContext<DisplaySettingsControl | null>(null);

export function useDisplaySettings(): DisplaySettingsControl {
  const control = useContext(DisplaySettingsContext);

  if (control === null) {
    throw new Error(
      "DisplaySettingsProvider must enclose any component that reads the display settings",
    );
  }

  return control;
}

/**
 * How half points are written. Points are written by plain functions rather
 * than hooks, so a component that reads this renders everything below it
 * again when the style changes; `App` does, for the whole app.
 */
export function useHalfPointStyle(): HalfPointStyle {
  return useDisplaySettings().settings.halfPoints;
}

/**
 * How the Engine card shows a search under way. The card is drawn alone in
 * some places, as in its own tests, so it falls back to the default there.
 */
export function useSearchProgressStyle(): SearchProgressStyle {
  return (
    useContext(DisplaySettingsContext)?.settings.searchProgress ?? DEFAULT_SEARCH_PROGRESS_STYLE
  );
}
