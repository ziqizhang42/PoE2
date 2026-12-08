import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { AnalysisSettingsDialog, type LoadedEngineSource } from "./analysis-settings-control.tsx";
import {
  ANALYSIS_TIME_CHOICES,
  DEFAULT_ENGINE_SETTINGS,
  HASH_SIZES_MB,
  MAX_ANALYSIS_TIME_MS,
} from "./analysis-settings.ts";
import type { LoadedEngine } from "./engine-worker-protocol.ts";

const EIGHT_THREADS = { maxThreads: 8 } as const;

function engineThatGot(loaded: LoadedEngine | null): LoadedEngineSource {
  return { loadedEngine: () => loaded, subscribe: () => () => {} };
}

describe("AnalysisSettingsDialog", () => {
  it("presents Multi-PV count with the two time budgets", () => {
    render(
      <AnalysisSettingsDialog
        settings={DEFAULT_ENGINE_SETTINGS}
        onSave={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );

    const dialog = screen.getByRole("dialog", { name: "Engine settings" });
    const candidates = screen.getByRole("combobox", { name: "Candidate lines" });
    const live = screen.getByRole("slider", { name: "Live analysis time" });
    const game = screen.getByRole("slider", { name: "Game analysis time per move" });

    expect(dialog.parentElement).toHaveClass("fixed", "place-items-center");
    expect(candidates).toHaveValue("1");
    expect(screen.getAllByRole("option")).toHaveLength(5);
    expect(live).toHaveValue("0");
    expect(game).toHaveValue("0");
    expect(live).toHaveAttribute("max", String(ANALYSIS_TIME_CHOICES.length - 1));
    expect(game).toHaveAttribute("max", String(ANALYSIS_TIME_CHOICES.length - 1));
    expect(screen.queryByText(/choose how many candidate/u)).not.toBeInTheDocument();
    expect(screen.queryByText(/time spent/u)).not.toBeInTheDocument();
  });

  it("maps the live endpoint to a 12-hour request and saves both drafts", async () => {
    const onSave = vi.fn();
    render(
      <AnalysisSettingsDialog
        settings={DEFAULT_ENGINE_SETTINGS}
        onSave={onSave}
        onDismiss={vi.fn()}
      />,
    );

    const live = screen.getByRole("slider", { name: "Live analysis time" });
    const game = screen.getByRole("slider", { name: "Game analysis time per move" });
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Candidate lines" }), "5");
    fireEvent.change(live, { target: { value: String(ANALYSIS_TIME_CHOICES.length - 1) } });
    fireEvent.change(game, { target: { value: "4" } });

    expect(live).toHaveAttribute("aria-valuetext", "12 hours");
    expect(screen.getAllByText("12 hours")).toHaveLength(2);
    expect(game).toHaveAttribute("aria-valuetext", "20 seconds per move");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(onSave).toHaveBeenCalledWith({
      ...DEFAULT_ENGINE_SETTINGS,
      candidateCount: 5,
      liveAnalysisTimeMs: MAX_ANALYSIS_TIME_MS,
      gameAnalysisTimeMs: 20_000,
    });
  });

  it("offers threads up to what the page allows and the table in powers of two", async () => {
    const onSave = vi.fn();
    render(
      <AnalysisSettingsDialog
        settings={DEFAULT_ENGINE_SETTINGS}
        onSave={onSave}
        onDismiss={vi.fn()}
        threadSupport={EIGHT_THREADS}
        engine={engineThatGot(null)}
      />,
    );

    const threads = screen.getByRole("slider", { name: "Threads" });
    const table = screen.getByRole("slider", { name: "Search table" });
    expect(threads).toHaveValue("0");
    expect(threads).toHaveAttribute("max", "7");
    expect(threads).toHaveAttribute("aria-valuetext", "1 thread");
    expect(table).toHaveAttribute("max", String(HASH_SIZES_MB.length - 1));
    expect(table).toHaveAttribute("aria-valuetext", "64 megabytes");
    expect(table).toHaveAccessibleDescription(/The engine takes 80 MB in all\./u);

    fireEvent.change(threads, { target: { value: "3" } });
    fireEvent.change(table, { target: { value: String(HASH_SIZES_MB.indexOf(256)) } });

    expect(threads).toHaveAttribute("aria-valuetext", "4 threads");
    expect(table).toHaveAttribute("aria-valuetext", "256 megabytes");
    expect(table).toHaveAccessibleDescription(/The engine takes 278 MB in all\./u);
    fireEvent.change(table, { target: { value: String(HASH_SIZES_MB.length - 1) } });
    expect(table).toHaveAttribute("aria-valuetext", "2 gigabytes");
    expect(screen.getAllByText("2 GB")).toHaveLength(2);
    expect(table).toHaveAccessibleDescription(/The engine takes 2,070 MB in all\./u);
    fireEvent.change(table, { target: { value: String(HASH_SIZES_MB.indexOf(256)) } });
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(onSave).toHaveBeenCalledWith({ ...DEFAULT_ENGINE_SETTINGS, threads: 4, hashMb: 256 });
    expect(screen.queryByText(/The engine is running/u)).not.toBeInTheDocument();
  });

  it("shows saved threads beyond what this page allows as its most", () => {
    render(
      <AnalysisSettingsDialog
        settings={{ ...DEFAULT_ENGINE_SETTINGS, threads: 12 }}
        onSave={vi.fn()}
        onDismiss={vi.fn()}
        threadSupport={EIGHT_THREADS}
        engine={engineThatGot(null)}
      />,
    );

    expect(screen.getByRole("slider", { name: "Threads" })).toHaveAttribute(
      "aria-valuetext",
      "8 threads",
    );
  });

  it("offers every thread a large machine's browser reports", () => {
    render(
      <AnalysisSettingsDialog
        settings={{ ...DEFAULT_ENGINE_SETTINGS, threads: 48 }}
        onSave={vi.fn()}
        onDismiss={vi.fn()}
        threadSupport={{ maxThreads: 64 }}
        engine={engineThatGot(null)}
      />,
    );

    const threads = screen.getByRole("slider", { name: "Threads" });
    expect(threads).toHaveAttribute("max", "63");
    expect(threads).toHaveAttribute("aria-valuetext", "48 threads");
    expect(screen.getByRole("slider", { name: "Search table" })).toHaveAccessibleDescription(
      /The engine takes 174 MB in all\./u,
    );
  });

  it("explains why the engine has one thread where the page allows no more", () => {
    render(
      <AnalysisSettingsDialog
        settings={{ ...DEFAULT_ENGINE_SETTINGS, threads: 4 }}
        onSave={vi.fn()}
        onDismiss={vi.fn()}
        threadSupport={{
          maxThreads: 1,
          code: "not_cross_origin_isolated",
          reason: "the page is not cross-origin isolated",
        }}
        engine={engineThatGot(null)}
      />,
    );

    expect(screen.queryByRole("slider", { name: "Threads" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Threads" })).toBeInTheDocument();
    expect(screen.getByText("1 thread")).toBeInTheDocument();
    expect(screen.getByText(/served without the headers/u)).toBeInTheDocument();
    expect(screen.getByRole("slider", { name: "Search table" })).toHaveAccessibleDescription(
      /The engine takes 80 MB in all\./u,
    );
  });

  it("says what the running engine got, and why when it is less", () => {
    const { rerender } = render(
      <AnalysisSettingsDialog
        settings={{ ...DEFAULT_ENGINE_SETTINGS, threads: 4 }}
        onSave={vi.fn()}
        onDismiss={vi.fn()}
        threadSupport={EIGHT_THREADS}
        engine={engineThatGot({ threads: 4, hashMb: 64, maxThreads: 8, fallback: null })}
      />,
    );
    expect(
      screen.getByText("The engine is running on 4 threads with a 64 MB table."),
    ).toBeInTheDocument();

    rerender(
      <AnalysisSettingsDialog
        settings={{ ...DEFAULT_ENGINE_SETTINGS, threads: 4 }}
        onSave={vi.fn()}
        onDismiss={vi.fn()}
        threadSupport={EIGHT_THREADS}
        engine={engineThatGot({
          threads: 1,
          hashMb: 64,
          maxThreads: 8,
          fallback: "threads_failed",
        })}
      />,
    );
    expect(
      screen.getByText(
        "The browser would not start the engine's extra threads, so it is running on 1 thread with a 64 MB table.",
      ),
    ).toBeInTheDocument();
  });

  it("dismisses without saving a changed draft", async () => {
    const onSave = vi.fn();
    const onDismiss = vi.fn();
    render(
      <AnalysisSettingsDialog
        settings={DEFAULT_ENGINE_SETTINGS}
        onSave={onSave}
        onDismiss={onDismiss}
      />,
    );

    fireEvent.change(screen.getByRole("slider", { name: "Live analysis time" }), {
      target: { value: "8" },
    });
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Candidate lines" }), "3");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onDismiss).toHaveBeenCalledOnce();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("restarts the engine at once, without saving or closing", async () => {
    const onSave = vi.fn();
    const onDismiss = vi.fn();
    const onRestart = vi.fn();
    render(
      <AnalysisSettingsDialog
        settings={DEFAULT_ENGINE_SETTINGS}
        onSave={onSave}
        onDismiss={onDismiss}
        onRestart={onRestart}
      />,
    );

    const restart = screen.getByRole("button", { name: "Restart engine" });
    expect(restart).toHaveAccessibleDescription(/loads it afresh, freeing its memory/u);
    expect(screen.queryByText("Restarted")).not.toBeInTheDocument();
    await userEvent.click(restart);

    expect(onRestart).toHaveBeenCalledOnce();
    expect(screen.getByText("Restarted")).toHaveAttribute("role", "status");
    expect(onSave).not.toHaveBeenCalled();
    expect(onDismiss).not.toHaveBeenCalled();
  });
});
