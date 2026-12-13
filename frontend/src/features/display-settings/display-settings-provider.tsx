import { useMemo, useState, type ReactNode } from "react";

import { setHalfPointStyle } from "../../board/half-points.ts";
import { DisplaySettingsContext, type DisplaySettingsControl } from "./display-settings-context.ts";
import {
  browserDisplaySettingsStorage,
  DEFAULT_DISPLAY_SETTINGS,
  type DisplaySettings,
  type DisplaySettingsStorage,
} from "./display-settings.ts";

type DisplaySettingsProviderProps = {
  children: ReactNode;
  storage?: DisplaySettingsStorage;
};

export function DisplaySettingsProvider({ children, storage }: DisplaySettingsProviderProps) {
  const [settingsStorage] = useState(() => storage ?? browserDisplaySettingsStorage());
  const [settings, setSettings] = useState<DisplaySettings>(
    () => settingsStorage.read() ?? DEFAULT_DISPLAY_SETTINGS,
  );

  const value = useMemo<DisplaySettingsControl>(
    () => ({
      settings,
      change: (changes) => {
        const next = { ...settings, ...changes };
        settingsStorage.write(next);
        setSettings(next);
      },
    }),
    [settings, settingsStorage],
  );

  // Set as each render begins, before anything below writes a point; `App`
  // reads the style too, so every page renders again when it changes.
  setHalfPointStyle(settings.halfPoints);

  return <DisplaySettingsContext value={value}>{children}</DisplaySettingsContext>;
}
