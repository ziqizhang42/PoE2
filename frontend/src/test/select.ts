import { within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

/** The list a themed drop-down opens, open or not. */
function listOf(combobox: HTMLElement): HTMLElement {
  const list = document.getElementById(combobox.getAttribute("aria-controls") ?? "");
  if (list === null) {
    throw new Error("The drop-down controls no list.");
  }
  return list;
}

/** Opens a themed drop-down and chooses the option called `name`. */
export async function chooseOption(combobox: HTMLElement, name: string): Promise<void> {
  await userEvent.click(combobox);
  await userEvent.click(within(listOf(combobox)).getByRole("option", { name }));
}

/** The options a themed drop-down offers, in order, without opening it. */
export function optionNames(combobox: HTMLElement): string[] {
  return within(listOf(combobox))
    .getAllByRole("option", { hidden: true })
    .map((option) => option.textContent);
}
