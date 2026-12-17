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
  it("starts with the board at its usual size, the ladder hidden, the timeline a line on a marked scale, engine moves as ghost pieces, halves as decimals, and searches as a line", () => {
    expect(DEFAULT_DISPLAY_SETTINGS).toEqual({
      largeBoard: false,
      showAllGains: false,
      exponentLadder: false,
      timelineChart: "line",
      timelineAxis: true,
      timelineGridlines: true,
      candidateMarks: "ghost",
      candidateEvaluations: false,
      halfPoints: "decimal",
      searchProgress: "line",
    });
  });

  it("round-trips a choice", () => {
    const store = memoryStore();
    const storage = browserDisplaySettingsStorage(store);

    const chosen = {
      largeBoard: true,
      showAllGains: true,
      exponentLadder: true,
      timelineChart: "bars",
      timelineAxis: false,
      timelineGridlines: false,
      candidateMarks: "corner",
      candidateEvaluations: true,
      halfPoints: "fraction",
      searchProgress: "ring",
    } as const;
    storage.write(chosen);

    expect(storage.read()).toEqual(chosen);
    expect(store.entries.get(DISPLAY_SETTINGS_STORAGE_KEY)).toBe(
      '{"largeBoard":true,"showAllGains":true,"exponentLadder":true,"timelineChart":"bars","timelineAxis":false,"timelineGridlines":false,"candidateMarks":"corner","candidateEvaluations":true,"halfPoints":"fraction","searchProgress":"ring"}',
    );
  });

  it("reads nothing as not chosen", () => {
    expect(browserDisplaySettingsStorage(memoryStore()).read()).toBeNull();
  });

  it("keeps the default for a setting that is missing or unreadable", () => {
    for (const stored of [
      "{}",
      '{"largeBoard":"yes","exponentLadder":"no","timelineChart":"pie","timelineAxis":1,"timelineGridlines":null,"candidateMarks":"circle","candidateEvaluations":"yes","halfPoints":"0.5","searchProgress":"spinner"}',
    ]) {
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
