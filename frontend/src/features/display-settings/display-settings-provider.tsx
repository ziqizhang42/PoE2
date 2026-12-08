import { useMemo, useState, type ReactNode } from "react";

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

  return <DisplaySettingsContext value={value}>{children}</DisplaySettingsContext>;
}
