import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { describe, expect, it, vi } from "vitest";

import { candidateLinesButton, chooseCandidateLines } from "../../test/candidate-lines.ts";
import { chooseOption, optionNames } from "../../test/select.ts";
import { AnalysisSettingsDialog, type LoadedEngineSource } from "./analysis-settings-control.tsx";
import {
  ANALYSIS_NODE_CHOICES,
  ANALYSIS_TIME_CHOICES,
  DEFAULT_ENGINE_SETTINGS,
  HASH_SIZES_MB,
  MAX_ANALYSIS_TIME_MS,
} from "./analysis-settings.ts";
import { DEFAULT_MCTS_NET, DEFAULT_NET, NO_NET } from "./engine-nets.ts";
import type { LoadedEngine } from "./engine-worker-protocol.ts";

const EIGHT_THREADS = { maxThreads: 8 } as const;

function engineThatGot(loaded: LoadedEngine | null): LoadedEngineSource {
  return { loadedEngine: () => loaded, subscribe: () => () => {} };
}

describe("AnalysisSettingsDialog", () => {
  it("presents Multi-PV count with the two time budgets", async () => {
    render(
      <AnalysisSettingsDialog
        settings={DEFAULT_ENGINE_SETTINGS}
        onSave={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );

    const dialog = screen.getByRole("dialog", { name: "Engine settings" });
    const candidates = candidateLinesButton();
    const live = screen.getByRole("slider", { name: "Live analysis" });
    const game = screen.getByRole("slider", { name: "Game analysis" });

    expect(dialog.parentElement).toHaveClass("fixed", "place-items-center");
    expect(candidates).toHaveAccessibleName("Candidate lines 1 line");
    expect(candidates).toHaveAttribute("aria-expanded", "false");
    // A panel with a slider of lines that snaps to each count; minimax counts no simulations.
    await userEvent.click(candidates);
    const lines = screen.getByRole("slider", { name: "Lines" });
    expect(lines).toHaveValue("0");
    expect(lines).toHaveAttribute("max", "4");
    expect(lines).toHaveAttribute("step", "1");
    expect(screen.queryByRole("slider", { name: "Sims" })).not.toBeInTheDocument();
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

    const live = screen.getByRole("slider", { name: "Live analysis" });
    const game = screen.getByRole("slider", { name: "Game analysis" });
    await chooseCandidateLines({ count: 5 });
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

  it("stops either search at a node count instead, keeping the time to switch back to", async () => {
    const onSave = vi.fn();
    render(
      <AnalysisSettingsDialog
        settings={{ ...DEFAULT_ENGINE_SETTINGS, liveAnalysisTimeMs: 5_000 }}
        onSave={onSave}
        onDismiss={vi.fn()}
      />,
    );

    const liveLimit = screen.getByRole("radiogroup", { name: "Live analysis limit" });
    expect(screen.getByRole("radiogroup", { name: "Game analysis limit" })).toBeVisible();
    expect(screen.getAllByRole("radio", { name: "Time" })[0]).toBeChecked();
    expect(screen.queryByText("Searches on one thread.")).not.toBeInTheDocument();

    await userEvent.click(screen.getAllByRole("radio", { name: "Nodes" })[0]!);

    const live = screen.getByRole("slider", { name: "Live analysis" });
    expect(liveLimit).toBeInTheDocument();
    expect(live).toHaveAttribute("max", String(ANALYSIS_NODE_CHOICES.length - 1));
    expect(live).toHaveAttribute("aria-valuetext", "1 million nodes");
    expect(screen.getByText("1M nodes")).toBeInTheDocument();
    expect(screen.getByText("Searches on one thread.")).toBeInTheDocument();

    fireEvent.change(live, {
      target: { value: String(ANALYSIS_NODE_CHOICES.indexOf(30_000_000)) },
    });
    expect(live).toHaveAttribute("aria-valuetext", "30 million nodes");

    await userEvent.click(screen.getAllByRole("radio", { name: "Nodes" })[1]!);
    expect(screen.getByRole("slider", { name: "Game analysis" })).toHaveAttribute(
      "aria-valuetext",
      "1 million nodes per move",
    );
    expect(screen.getByText("1M nodes / move")).toBeInTheDocument();

    await userEvent.click(screen.getAllByRole("radio", { name: "Time" })[0]!);
    expect(live).toHaveAttribute("aria-valuetext", "5 seconds");

    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledWith({
      ...DEFAULT_ENGINE_SETTINGS,
      liveAnalysisBy: "time",
      liveAnalysisTimeMs: 5_000,
      liveAnalysisNodes: 30_000_000,
      gameAnalysisBy: "nodes",
    });
  });

  it("chooses MCTS, whose node limits count simulations", async () => {
    const onSave = vi.fn();
    render(
      <AnalysisSettingsDialog
        settings={{ ...DEFAULT_ENGINE_SETTINGS, liveAnalysisBy: "nodes" }}
        onSave={onSave}
        onDismiss={vi.fn()}
        threadSupport={EIGHT_THREADS}
      />,
    );

    expect(screen.getByRole("radio", { name: "Minimax" })).toBeChecked();
    expect(screen.getByText("1M nodes")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("radio", { name: "MCTS" }));

    expect(screen.getByText("1M sims")).toBeInTheDocument();
    expect(screen.getAllByRole("radio", { name: "Simulations" })).toHaveLength(2);
    expect(screen.getByRole("slider", { name: "Live analysis" })).toHaveAttribute(
      "aria-valuetext",
      "1 million simulations",
    );
    // MCTS searches on the threads too, and sets aside a little more for its tree.
    expect(screen.getByText("Speeds up 7×7.")).toBeInTheDocument();
    expect(screen.getByText(/81 MB in total/u)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledWith({
      ...DEFAULT_ENGINE_SETTINGS,
      search: "mcts",
      liveAnalysisBy: "nodes",
    });
  });

  it("offers each search's own nets with how strong each is, keeping each choice", async () => {
    const onSave = vi.fn();
    render(
      <AnalysisSettingsDialog
        settings={{ ...DEFAULT_ENGINE_SETTINGS, net: "run0/g999" }}
        onSave={onSave}
        onDismiss={vi.fn()}
        threadSupport={EIGHT_THREADS}
      />,
    );

    expect(screen.getByRole("radiogroup", { name: "Search" })).toHaveAccessibleDescription(
      "Reads every reply. Values moves in points.",
    );
    const nets = screen.getByRole("combobox", { name: "Net" });
    // A saved net no longer offered shows as the strongest, which the engine loads for it.
    expect(nets).toHaveTextContent(DEFAULT_NET);
    expect(nets).toHaveAccessibleDescription(/^Strongest, built in\./u);
    await chooseOption(nets, "run1/g000");
    expect(nets).toHaveAccessibleDescription(
      "Scored 91.7% vs the netless v0.1 engine over 84 holdout games.",
    );
    // Last, the weakest: no net at all.
    await chooseOption(nets, "No net");
    expect(nets).toHaveAccessibleDescription(/^Scores two placements past each line/u);
    await chooseOption(nets, DEFAULT_NET);

    await chooseOption(nets, "run1/g001");

    // MCTS has nets of its own: its strongest, built in, the ones before it, and no net, its random playouts.
    await userEvent.click(screen.getByRole("radio", { name: "MCTS" }));
    expect(screen.getByRole("radiogroup", { name: "Search" })).toHaveAccessibleDescription(
      "Reads the likeliest moves deepest. Values moves by wins.",
    );
    const mctsNets = screen.getByRole("combobox", { name: "Net" });
    expect(mctsNets).toHaveTextContent(DEFAULT_MCTS_NET);
    expect(optionNames(mctsNets)).toEqual([
      DEFAULT_MCTS_NET,
      "mcts5/g002",
      "mcts5/g001",
      "mcts5/g000",
      "mcts4/g000",
      "mcts2/g000",
      "No net",
    ]);
    expect(mctsNets).toHaveAccessibleDescription(
      "Strongest, built in. Scored 52.5% vs mcts5/g002 over 376 holdout-v3 games.",
    );
    await chooseOption(mctsNets, "mcts2/g000");
    expect(mctsNets).toHaveAccessibleDescription(
      "Scored 75% vs random playouts over 108 holdout-v2 games.",
    );
    await chooseOption(mctsNets, "No net");
    expect(mctsNets).toHaveAccessibleDescription(/^Plays each line out with random moves/u);

    // Back on minimax its own choice is still there.
    await userEvent.click(screen.getByRole("radio", { name: "Minimax" }));
    expect(screen.getByRole("combobox", { name: "Net" })).toHaveTextContent("run1/g001");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledWith({
      ...DEFAULT_ENGINE_SETTINGS,
      net: "run1/g001",
      mctsNet: NO_NET,
    });
  });

  it("gives MCTS a slider of the share of its simulations under its lines, keeping each search's", async () => {
    const onSave = vi.fn();
    render(
      <AnalysisSettingsDialog
        settings={{ ...DEFAULT_ENGINE_SETTINGS, candidateCount: 3 }}
        onSave={onSave}
        onDismiss={vi.fn()}
      />,
    );

    await userEvent.click(screen.getByRole("radio", { name: "MCTS" }));
    expect(candidateLinesButton()).toHaveAccessibleName("Candidate lines 5 lines · ≥10% sims");
    await userEvent.click(candidateLinesButton());
    // MCTS's lines cost it nothing, so they go on past minimax's 5 to every move.
    const lines = screen.getByRole("slider", { name: "Lines" });
    expect(lines).toHaveAttribute("max", "7");
    await chooseCandidateLines({ count: 49 });
    expect(lines).toHaveAttribute("aria-valuetext", "all lines");
    expect(candidateLinesButton()).toHaveAccessibleName("Candidate lines all lines · ≥10% sims");
    await chooseCandidateLines({ count: 20 });
    expect(lines).toHaveAttribute("aria-valuetext", "up to 20 lines");
    const sims = screen.getByRole("slider", { name: "Sims" });
    expect(sims).toHaveAttribute("max", "4");
    expect(sims).toHaveAttribute("aria-valuetext", "at least 10% of the simulations");
    // Every line at any share is every move the engine gives.
    await chooseCandidateLines({ count: 49, share: "any" });
    expect(sims).toHaveAttribute("aria-valuetext", "any share of the simulations");
    expect(candidateLinesButton()).toHaveAccessibleName("Candidate lines all lines");
    await chooseCandidateLines({ count: 2, share: "1%" });
    expect(sims).toHaveAttribute("aria-valuetext", "at least 1% of the simulations");
    expect(screen.getByRole("slider", { name: "Lines" })).toHaveAttribute(
      "aria-valuetext",
      "up to 2 lines",
    );
    expect(candidateLinesButton()).toHaveAccessibleName("Candidate lines 2 lines · ≥1% sims");

    // Escape closes the panel and leaves the dialog open.
    await userEvent.keyboard("{Escape}");
    expect(candidateLinesButton()).toHaveAttribute("aria-expanded", "false");
    expect(candidateLinesButton()).toHaveFocus();
    expect(screen.getByRole("dialog", { name: "Engine settings" })).toBeInTheDocument();

    // Minimax has its own count still, and no simulations to weigh.
    await userEvent.click(screen.getByRole("radio", { name: "Minimax" }));
    expect(candidateLinesButton()).toHaveAccessibleName("Candidate lines 3 lines");
    await userEvent.click(candidateLinesButton());
    expect(screen.getByRole("slider", { name: "Lines" })).toHaveAttribute("max", "4");
    expect(screen.queryByRole("slider", { name: "Sims" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledWith({
      ...DEFAULT_ENGINE_SETTINGS,
      candidateCount: 3,
      mctsCandidateCount: 2,
      mctsLineShare: "1%",
    });
  });

  it("shows values for Player 1 by default, or for the side to move", async () => {
    const onSave = vi.fn();
    render(
      <AnalysisSettingsDialog
        settings={DEFAULT_ENGINE_SETTINGS}
        onSave={onSave}
        onDismiss={vi.fn()}
        threadSupport={EIGHT_THREADS}
      />,
    );

    const values = screen.getByRole("radiogroup", { name: "Values for" });
    expect(within(values).getByRole("radio", { name: "Player 1" })).toBeChecked();

    await userEvent.click(within(values).getByRole("radio", { name: "Side to move" }));

    expect(within(values).getByRole("radio", { name: "Side to move" })).toBeChecked();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledWith({ ...DEFAULT_ENGINE_SETTINGS, perspective: "sideToMove" });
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
    expect(table).toHaveAccessibleDescription(/80 MB in total\./u);

    fireEvent.change(threads, { target: { value: "3" } });
    fireEvent.change(table, { target: { value: String(HASH_SIZES_MB.indexOf(256)) } });

    expect(threads).toHaveAttribute("aria-valuetext", "4 threads");
    expect(table).toHaveAttribute("aria-valuetext", "256 megabytes");
    expect(table).toHaveAccessibleDescription(/278 MB in total\./u);
    fireEvent.change(table, { target: { value: String(HASH_SIZES_MB.length - 1) } });
    expect(table).toHaveAttribute("aria-valuetext", "2 gigabytes");
    expect(screen.getAllByText("2 GB")).toHaveLength(2);
    expect(table).toHaveAccessibleDescription(/2,070 MB in total\./u);
    fireEvent.change(table, { target: { value: String(HASH_SIZES_MB.indexOf(256)) } });
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(onSave).toHaveBeenCalledWith({ ...DEFAULT_ENGINE_SETTINGS, threads: 4, hashMb: 256 });
    expect(screen.queryByText(/Running on/u)).not.toBeInTheDocument();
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
      /174 MB in total\./u,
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
    expect(screen.getByText(/This page can't run the engine/u)).toBeInTheDocument();
    expect(screen.getByRole("slider", { name: "Search table" })).toHaveAccessibleDescription(
      /80 MB in total\./u,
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
    expect(screen.getByText("Running on 4 threads with a 64 MB table.")).toBeInTheDocument();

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
        "The browser wouldn't start more threads. Running on 1 thread with a 64 MB table.",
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

    fireEvent.change(screen.getByRole("slider", { name: "Live analysis" }), {
      target: { value: "8" },
    });
    await chooseCandidateLines({ count: 3 });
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
    expect(restart).toHaveAccessibleDescription(/Reloads the engine and frees its memory/u);
    expect(screen.queryByText("Restarted")).not.toBeInTheDocument();
    await userEvent.click(restart);

    expect(onRestart).toHaveBeenCalledOnce();
    expect(screen.getByText("Restarted")).toHaveAttribute("role", "status");
    expect(onSave).not.toHaveBeenCalled();
    expect(onDismiss).not.toHaveBeenCalled();
  });
});
