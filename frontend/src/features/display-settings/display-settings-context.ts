import { createContext, useContext } from "react";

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
