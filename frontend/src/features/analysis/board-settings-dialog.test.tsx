import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { STANDARD_VARIANT } from "@poe2/rules";

import { BoardSettingsDialog } from "./board-settings-dialog.tsx";

function slider(): HTMLElement {
  return screen.getByRole("slider", { name: "Player 2's handicap" });
}

describe("board settings dialog", () => {
  it("saves a size with its usual handicap, then a handicap set on the slider", async () => {
    const onSave = vi.fn();
    render(<BoardSettingsDialog variant={STANDARD_VARIANT} onSave={onSave} onDismiss={vi.fn()} />);

    expect(screen.getByRole("radio", { name: "7×7" })).toBeChecked();
    expect(slider()).toHaveValue("11");
    expect(slider()).toHaveAttribute("aria-valuetext", "5.5 points, the usual handicap");

    await userEvent.click(screen.getByRole("radio", { name: "5×5" }));
    expect(slider()).toHaveValue("16");
    expect(screen.getByText("8 points")).toBeInTheDocument();

    fireEvent.change(slider(), { target: { value: "2" } });
    expect(screen.getByText("1 point")).toBeInTheDocument();
    expect(slider()).toHaveAttribute("aria-valuetext", "1 point");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(onSave).toHaveBeenCalledWith({ boardSize: 5, handicapHalfPoints: 2 });
  });

  it("marks the usual handicap on the track only while the slider is elsewhere", () => {
    render(
      <BoardSettingsDialog
        variant={{ boardSize: 5, handicapHalfPoints: 0 }}
        onSave={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );

    expect(screen.getByText("0 points")).toBeInTheDocument();
    // 16 half-points is 40% of the way from 0 to 40.
    expect(screen.getByTestId("usual-handicap").style.left).toContain("40%");
    expect(screen.queryByText(/usual/u)).not.toBeInTheDocument();

    fireEvent.change(slider(), { target: { value: "16" } });

    expect(screen.queryByTestId("usual-handicap")).not.toBeInTheDocument();
  });

  it("offers every size and base, and says when the engine is off for the one chosen", async () => {
    const onSave = vi.fn();
    render(<BoardSettingsDialog variant={STANDARD_VARIANT} onSave={onSave} onDismiss={vi.fn()} />);

    expect(screen.queryByText(/it is off/u)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("radio", { name: "11×11" }));
    expect(
      screen.getByText("The engine plays only 3×3, 5×5 and 7×7, so it is off on 11×11."),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole("radio", { name: "the golden ratio" }));
    // Another size keeps the base.
    await userEvent.click(screen.getByRole("radio", { name: "5×5" }));
    expect(screen.getByRole("radio", { name: "the golden ratio" })).toBeChecked();
    expect(slider()).toHaveValue("16");
    expect(
      screen.getByText("The engine scores only base 2, so it is off under base φ."),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(onSave).toHaveBeenCalledWith({ boardSize: 5, handicapHalfPoints: 16, base: "phi" });
  });

  it("goes back to the standard base", async () => {
    const onSave = vi.fn();
    render(
      <BoardSettingsDialog
        variant={{ boardSize: 7, handicapHalfPoints: 11, base: "pi" }}
        onSave={onSave}
        onDismiss={vi.fn()}
      />,
    );

    await userEvent.click(screen.getByRole("radio", { name: "2" }));
    expect(screen.queryByText(/it is off/u)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(onSave).toHaveBeenCalledWith(STANDARD_VARIANT);
  });

  it("cancels without saving", async () => {
    const onSave = vi.fn();
    const onDismiss = vi.fn();
    render(
      <BoardSettingsDialog variant={STANDARD_VARIANT} onSave={onSave} onDismiss={onDismiss} />,
    );

    fireEvent.change(slider(), { target: { value: "40" } });
    expect(screen.getByText("20 points")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onDismiss).toHaveBeenCalledOnce();
    expect(onSave).not.toHaveBeenCalled();
  });
});
