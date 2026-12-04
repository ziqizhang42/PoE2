import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { STANDARD_VARIANT } from "@poe2/rules";

import { BoardSettingsDialog } from "./board-settings-dialog.tsx";

function slider(): HTMLElement {
  return screen.getByRole("slider", { name: "Player 2's head start" });
}

describe("board settings dialog", () => {
  it("saves a size with its usual head start, then a head start set on the slider", async () => {
    const onSave = vi.fn();
    render(<BoardSettingsDialog variant={STANDARD_VARIANT} onSave={onSave} onDismiss={vi.fn()} />);

    expect(screen.getByRole("radio", { name: "7×7" })).toBeChecked();
    expect(slider()).toHaveValue("11");
    expect(slider()).toHaveAttribute("aria-valuetext", "5½ points, the usual head start");

    await userEvent.click(screen.getByRole("radio", { name: "5×5" }));
    expect(slider()).toHaveValue("16");
    expect(screen.getByText("8 points")).toBeInTheDocument();

    fireEvent.change(slider(), { target: { value: "2" } });
    expect(screen.getByText("1 point")).toBeInTheDocument();
    expect(slider()).toHaveAttribute("aria-valuetext", "1 point");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(onSave).toHaveBeenCalledWith({ boardSize: 5, handicapHalfPoints: 2 });
  });

  it("marks the usual head start on the track only while the slider is elsewhere", () => {
    render(
      <BoardSettingsDialog
        variant={{ boardSize: 5, handicapHalfPoints: 0 }}
        onSave={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );

    expect(screen.getByText("0 points")).toBeInTheDocument();
    // 16 half-points is 40% of the way from 0 to 40.
    expect(screen.getByTestId("usual-head-start").style.left).toContain("40%");
    expect(screen.queryByText(/usual/u)).not.toBeInTheDocument();

    fireEvent.change(slider(), { target: { value: "16" } });

    expect(screen.queryByTestId("usual-head-start")).not.toBeInTheDocument();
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
