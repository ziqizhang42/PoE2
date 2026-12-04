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
    expect(slider()).toHaveAttribute("aria-valuetext", "5½ points");
    expect(screen.getByRole("button", { name: "usual 5½" })).toBeDisabled();

    await userEvent.click(screen.getByRole("radio", { name: "5×5" }));
    expect(slider()).toHaveValue("16");
    expect(screen.getByRole("button", { name: "usual 8" })).toBeDisabled();

    fireEvent.change(slider(), { target: { value: "2" } });
    expect(screen.getByText("1 point")).toBeInTheDocument();
    expect(slider()).toHaveAccessibleDescription(/a full board finish level, which is a draw/u);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(onSave).toHaveBeenCalledWith({ boardSize: 5, handicapHalfPoints: 2 });
  });

  it("puts the head start back to the board's usual one", async () => {
    const onSave = vi.fn();
    render(
      <BoardSettingsDialog
        variant={{ boardSize: 5, handicapHalfPoints: 0 }}
        onSave={onSave}
        onDismiss={vi.fn()}
      />,
    );

    expect(screen.getByText("0 points")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "usual 8" }));
    expect(slider()).toHaveValue("16");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(onSave).toHaveBeenCalledWith({ boardSize: 5, handicapHalfPoints: 16 });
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
