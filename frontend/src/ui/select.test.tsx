import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { Select } from "./select.tsx";

const FRUITS = [
  { value: "apple", label: "Apple" },
  { value: "banana", label: "Banana" },
  { value: "blueberry", label: "Blueberry" },
  { value: "cherry", label: "Cherry" },
] as const;

type Fruit = (typeof FRUITS)[number]["value"];

function Fruits({ onChange = () => {} }: { readonly onChange?: (fruit: Fruit) => void }) {
  const [fruit, setFruit] = useState<Fruit>("banana");
  return (
    <Select
      value={fruit}
      options={FRUITS}
      label="Fruit"
      onChange={(next) => {
        setFruit(next);
        onChange(next);
      }}
    />
  );
}

describe("Select", () => {
  it("shows the chosen option, and opens a list of them all with it selected", async () => {
    render(<Fruits />);
    const fruit = screen.getByRole("combobox", { name: "Fruit" });

    expect(fruit).toHaveTextContent("Banana");
    expect(fruit).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();

    await userEvent.click(fruit);
    expect(fruit).toHaveAttribute("aria-expanded", "true");
    const list = screen.getByRole("listbox", { name: "Fruit" });
    expect(list).toBeVisible();
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Apple",
      "Banana",
      "Blueberry",
      "Cherry",
    ]);
    expect(screen.getByRole("option", { name: "Banana" })).toHaveAttribute("aria-selected", "true");
  });

  it("chooses with a click, closing the list and keeping focus", async () => {
    const onChange = vi.fn();
    render(<Fruits onChange={onChange} />);
    const fruit = screen.getByRole("combobox", { name: "Fruit" });

    await userEvent.click(fruit);
    await userEvent.click(screen.getByRole("option", { name: "Cherry" }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith("cherry");
    expect(fruit).toHaveTextContent("Cherry");
    expect(fruit).toHaveAttribute("aria-expanded", "false");
    expect(fruit).toHaveFocus();

    // Choosing the option already chosen changes nothing.
    await userEvent.click(fruit);
    await userEvent.click(screen.getByRole("option", { name: "Cherry" }));
    expect(onChange).toHaveBeenCalledOnce();
  });

  it("moves through the options from the keyboard, and jumps by letter", async () => {
    const onChange = vi.fn();
    render(<Fruits onChange={onChange} />);
    const fruit = screen.getByRole("combobox", { name: "Fruit" });
    fruit.focus();

    await userEvent.keyboard("{ArrowDown}");
    expect(fruit).toHaveAttribute("aria-expanded", "true");
    const active = () => document.getElementById(fruit.getAttribute("aria-activedescendant") ?? "");
    expect(active()).toHaveTextContent("Banana");

    await userEvent.keyboard("{ArrowDown}");
    expect(active()).toHaveTextContent("Blueberry");
    await userEvent.keyboard("{End}");
    expect(active()).toHaveTextContent("Cherry");
    await userEvent.keyboard("{ArrowDown}");
    expect(active()).toHaveTextContent("Cherry");
    await userEvent.keyboard("{Home}");
    expect(active()).toHaveTextContent("Apple");
    // A letter goes to the next option starting with it, round again from the top.
    await userEvent.keyboard("b");
    expect(active()).toHaveTextContent("Banana");
    await userEvent.keyboard("b");
    expect(active()).toHaveTextContent("Blueberry");

    await userEvent.keyboard("{Enter}");
    expect(onChange).toHaveBeenCalledExactlyOnceWith("blueberry");
    expect(fruit).toHaveAttribute("aria-expanded", "false");
    expect(fruit).not.toHaveAttribute("aria-activedescendant");
  });

  it("closes on Escape without closing what it sits in, and on a press elsewhere", async () => {
    const onOuterKey = vi.fn();
    render(
      <div onKeyDown={(event) => onOuterKey(event.key)}>
        <Fruits />
        <p>Elsewhere</p>
      </div>,
    );
    const fruit = screen.getByRole("combobox", { name: "Fruit" });

    await userEvent.click(fruit);
    await userEvent.keyboard("{Escape}");
    expect(fruit).toHaveAttribute("aria-expanded", "false");
    expect(onOuterKey).not.toHaveBeenCalledWith("Escape");

    await userEvent.click(fruit);
    await userEvent.click(screen.getByText("Elsewhere"));
    expect(fruit).toHaveAttribute("aria-expanded", "false");
  });

  it("does nothing while disabled", async () => {
    render(<Select value="apple" options={FRUITS} label="Fruit" disabled onChange={vi.fn()} />);
    const fruit = screen.getByRole("combobox", { name: "Fruit" });

    expect(fruit).toHaveAttribute("aria-disabled", "true");
    expect(fruit).not.toHaveAttribute("tabindex", "0");
    fruit.click();
    expect(fruit).toHaveAttribute("aria-expanded", "false");
  });
});
