import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { describe, expect, it, vi } from "vitest";

import {
  DEFAULT_ENGINE_SETTINGS,
  type EngineSettings,
  type EngineSettingsStorage,
} from "./analysis-settings.ts";
import type { BrowserEngineClient } from "./browser-engine-client.ts";
import { useEngineSettings } from "./engine-settings-context.ts";
import { EngineSettingsProvider } from "./engine-settings-provider.tsx";

function storageHolding(settings: EngineSettings): EngineSettingsStorage {
  return { read: () => settings, write: vi.fn() };
}

describe("EngineSettingsProvider", () => {
  it("gives the engine its saved search, threads and table before any child searches", async () => {
    const configure = vi.fn<BrowserEngineClient["configure"]>();
    const seenByChild: unknown[] = [];

    function Searcher() {
      const { settings, saveSettings } = useEngineSettings();
      useEffect(() => {
        seenByChild.push(configure.mock.lastCall?.[0]);
      }, []);
      return (
        <button
          type="button"
          onClick={() => {
            saveSettings({ ...settings, threads: 2 });
          }}
        >
          Two threads
        </button>
      );
    }

    function SearcherWithMcts() {
      const { settings, saveSettings } = useEngineSettings();
      return (
        <button
          type="button"
          onClick={() => {
            saveSettings({ ...settings, search: "mcts" });
          }}
        >
          MCTS
        </button>
      );
    }

    render(
      <EngineSettingsProvider
        storage={storageHolding({ ...DEFAULT_ENGINE_SETTINGS, threads: 6, hashMb: 256 })}
        engine={{ configure }}
      >
        <Searcher />
        <SearcherWithMcts />
      </EngineSettingsProvider>,
    );

    const net = DEFAULT_ENGINE_SETTINGS.net;
    expect(seenByChild).toEqual([{ threads: 6, hashMb: 256, search: "minimax", net }]);
    await userEvent.click(screen.getByRole("button", { name: "Two threads" }));
    expect(configure).toHaveBeenLastCalledWith({ threads: 2, hashMb: 256, search: "minimax", net });
    await userEvent.click(screen.getByRole("button", { name: "MCTS" }));
    expect(configure).toHaveBeenLastCalledWith({ threads: 2, hashMb: 256, search: "mcts", net });
  });
});
