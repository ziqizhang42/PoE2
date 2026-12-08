import { describe, expect, it } from "vitest";

import type { KeyValueStore } from "../../theme/theme.ts";
import {
  browserDisplaySettingsStorage,
  DEFAULT_DISPLAY_SETTINGS,
  DISPLAY_SETTINGS_STORAGE_KEY,
} from "./display-settings.ts";

function memoryStore(initial: Record<string, string> = {}): KeyValueStore & {
  entries: Map<string, string>;
} {
  const entries = new Map(Object.entries(initial));
  return {
    entries,
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => {
      entries.set(key, value);
    },
  };
}

describe("browserDisplaySettingsStorage", () => {
  it("starts with the exponent ladder hidden and the timeline as a line", () => {
    expect(DEFAULT_DISPLAY_SETTINGS).toEqual({ exponentLadder: false, timelineChart: "line" });
  });

  it("round-trips a choice", () => {
    const store = memoryStore();
    const storage = browserDisplaySettingsStorage(store);

    storage.write({ exponentLadder: true, timelineChart: "bars" });

    expect(storage.read()).toEqual({ exponentLadder: true, timelineChart: "bars" });
    expect(store.entries.get(DISPLAY_SETTINGS_STORAGE_KEY)).toBe(
      '{"exponentLadder":true,"timelineChart":"bars"}',
    );
  });

  it("reads nothing as not chosen", () => {
    expect(browserDisplaySettingsStorage(memoryStore()).read()).toBeNull();
  });

  it("keeps the default for a setting that is missing or unreadable", () => {
    for (const stored of ["{}", '{"exponentLadder":"no","timelineChart":"pie"}']) {
      const storage = browserDisplaySettingsStorage(
        memoryStore({ [DISPLAY_SETTINGS_STORAGE_KEY]: stored }),
      );
      expect(storage.read()).toEqual(DEFAULT_DISPLAY_SETTINGS);
    }
  });

  it.each([
    ["invalid JSON", "not json"],
    ["a bare value", "42"],
    ["a list", "[]"],
  ])("treats %s as not chosen", (_label, stored) => {
    const storage = browserDisplaySettingsStorage(
      memoryStore({ [DISPLAY_SETTINGS_STORAGE_KEY]: stored }),
    );
    expect(storage.read()).toBeNull();
  });

  it("works without any storage at all", () => {
    const storage = browserDisplaySettingsStorage(null);

    expect(storage.read()).toBeNull();
    expect(() => {
      storage.write(DEFAULT_DISPLAY_SETTINGS);
    }).not.toThrow();
  });
});
