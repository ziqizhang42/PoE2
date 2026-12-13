import { useCallback, useLayoutEffect, useMemo, useState, type ReactNode } from "react";

import {
  browserEngineSettingsStorage,
  DEFAULT_ENGINE_SETTINGS,
  type EngineSettings,
  type EngineSettingsStorage,
} from "./analysis-settings.ts";
import { browserEngineClient, type BrowserEngineClient } from "./browser-engine-client.ts";
import { EngineSettingsContext, type EngineSettingsControl } from "./engine-settings-context.ts";

export function EngineSettingsProvider({
  children,
  storage,
  engine = browserEngineClient,
}: {
  readonly children: ReactNode;
  readonly storage?: EngineSettingsStorage;
  readonly engine?: Pick<BrowserEngineClient, "configure">;
}) {
  const [settingsStorage] = useState(() => storage ?? browserEngineSettingsStorage());
  const [settings, setSettings] = useState<EngineSettings>(
    () => settingsStorage.read() ?? DEFAULT_ENGINE_SETTINGS,
  );
  const { threads, hashMb, search, net } = settings;

  // A layout effect: searches start in children's effects or event handlers,
  // and a child's effect runs before its parent's, so a plain effect here would
  // let the first search create an engine with the defaults, only to end it.
  useLayoutEffect(() => {
    engine.configure({ threads, hashMb, search, net });
  }, [engine, hashMb, net, search, threads]);

  const saveSettings = useCallback(
    (next: EngineSettings) => {
      settingsStorage.write(next);
      setSettings(next);
    },
    [settingsStorage],
  );

  const value = useMemo<EngineSettingsControl>(
    () => ({ settings, saveSettings }),
    [saveSettings, settings],
  );

  return <EngineSettingsContext value={value}>{children}</EngineSettingsContext>;
}
