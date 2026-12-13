import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

import { CheckIcon, ChevronDownIcon } from "./icons.tsx";

export interface SelectOption<Value extends string> {
  readonly value: Value;
  readonly label: string;
}

/** How the closed control looks; the list it opens looks the same everywhere. */
const TRIGGER = {
  /** A chosen chip, to sit among chips. */
  chip: "select-chip rounded-full py-1.5 pr-3 pl-4 text-sm font-medium",
  /** A field in a settings section. */
  field:
    "rounded-sm border border-line bg-surface py-2 pr-2.5 pl-3 text-sm font-semibold text-ink hover:border-ink-3",
  /** A small, quiet one beside a title. */
  quiet:
    "rounded-sm border border-line bg-sunken py-1 pr-1.5 pl-2 text-xs text-ink-2 hover:text-ink",
} as const;

/** About an option's height, to judge whether the list fits below. */
const OPTION_PX = 36;
const LIST_MAX_PX = 288;

/**
 * A drop-down in the site's own look, in place of the browser's: a combobox
 * that opens a listbox of `options` (the ARIA select-only combobox). Focus
 * stays on the combobox while the list is open. Arrows, Home and End move
 * through the options, Enter or Space chooses one, a letter jumps to the next
 * option starting with it, and Escape, Tab or a click elsewhere closes the
 * list. It opens upwards when there is no room below.
 *
 * Name it with `labelledBy`, the ID of a visible label, or `label`.
 */
export function Select<Value extends string>({
  value,
  options,
  onChange,
  label,
  labelledBy,
  describedBy,
  look = "field",
  align = "start",
  disabled = false,
}: {
  readonly value: Value;
  readonly options: readonly SelectOption<Value>[];
  readonly onChange: (value: Value) => void;
  readonly label?: string;
  readonly labelledBy?: string;
  readonly describedBy?: string;
  readonly look?: keyof typeof TRIGGER;
  /** Which edge of the control the open list lines up with. */
  readonly align?: "start" | "end";
  readonly disabled?: boolean;
}) {
  const listId = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [above, setAbove] = useState(false);
  const [active, setActive] = useState(0);
  const chosen = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const optionId = (index: number) => `${listId}-${String(index)}`;

  // A press anywhere else closes the list.
  useEffect(() => {
    if (!open) {
      return;
    }
    const close = (event: PointerEvent) => {
      if (!(event.target instanceof Node && root.current?.contains(event.target) === true)) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
    };
  }, [open]);

  // Keep the option the arrows reach in view.
  useEffect(() => {
    if (open) {
      document.getElementById(optionId(active))?.scrollIntoView?.({ block: "nearest" });
    }
  });

  const openList = (): void => {
    const box = trigger.current?.getBoundingClientRect();
    const needed = Math.min(options.length * OPTION_PX + 16, LIST_MAX_PX);
    const below = box === undefined ? needed : window.innerHeight - box.bottom;
    setAbove(box !== undefined && below < needed && box.top > below);
    setActive(chosen);
    setOpen(true);
  };

  const choose = (index: number): void => {
    setOpen(false);
    const option = options[index];
    if (option !== undefined && option.value !== value) {
      onChange(option.value);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (disabled) {
      return;
    }
    const last = options.length - 1;
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) {
        event.preventDefault();
        openList();
      }
      return;
    }
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        setActive((index) => Math.min(last, index + 1));
        return;
      case "ArrowUp":
        event.preventDefault();
        setActive((index) => Math.max(0, index - 1));
        return;
      case "Home":
        event.preventDefault();
        setActive(0);
        return;
      case "End":
        event.preventDefault();
        setActive(last);
        return;
      case "Enter":
      case " ":
        event.preventDefault();
        choose(active);
        return;
      case "Escape":
        // Closes the list, not a dialog it is in.
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        return;
      case "Tab":
        setOpen(false);
        return;
    }
    if (event.key.length === 1) {
      const letter = event.key.toLowerCase();
      const next = [...options.keys()]
        .map((offset) => (active + 1 + offset) % options.length)
        .find((index) => options[index]?.label.toLowerCase().startsWith(letter) === true);
      if (next !== undefined) {
        setActive(next);
      }
    }
  };

  return (
    <div ref={root} className="relative inline-flex">
      <div
        ref={trigger}
        role="combobox"
        tabIndex={disabled ? -1 : 0}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-disabled={disabled || undefined}
        {...(open ? { "aria-activedescendant": optionId(active) } : {})}
        {...(labelledBy === undefined
          ? { "aria-label": label }
          : { "aria-labelledby": labelledBy })}
        {...(describedBy === undefined ? {} : { "aria-describedby": describedBy })}
        onClick={() => {
          if (!disabled) {
            if (open) {
              setOpen(false);
            } else {
              openList();
            }
          }
        }}
        onKeyDown={onKeyDown}
        className={`inline-flex cursor-pointer items-center gap-2 whitespace-nowrap transition-[background-color,border-color,color] duration-150 select-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-pen-1 aria-disabled:pointer-events-none aria-disabled:opacity-55 ${TRIGGER[look]}`}
      >
        <span>{options[chosen]?.label}</span>
        <span
          className={`shrink-0 transition-transform duration-150 ${open ? "rotate-180" : ""} ${look === "chip" ? "text-pen-1-text" : "text-ink-3"}`}
        >
          <ChevronDownIcon className="size-3.5" />
        </span>
      </div>
      <ul
        id={listId}
        role="listbox"
        hidden={!open}
        {...(labelledBy === undefined
          ? { "aria-label": label }
          : { "aria-labelledby": labelledBy })}
        className={`absolute z-40 max-h-72 w-max min-w-full overflow-y-auto rounded-md border border-card-line bg-surface p-1 shadow-lift-2 ${above ? "bottom-full mb-1.5" : "top-full mt-1.5"} ${align === "end" ? "right-0" : "left-0"}`}
      >
        {options.map((option, index) => {
          const selected = index === chosen;
          return (
            <li
              key={option.value}
              id={optionId(index)}
              role="option"
              aria-selected={selected}
              // Keeps focus on the combobox.
              onPointerDown={(event) => {
                event.preventDefault();
              }}
              onPointerMove={() => {
                setActive(index);
              }}
              onClick={() => {
                choose(index);
              }}
              className={`flex cursor-pointer items-center justify-between gap-4 rounded-sm px-3 py-1.5 text-sm whitespace-nowrap ${index === active ? "bg-sunken" : ""} ${selected ? "font-semibold text-pen-1-text" : index === active ? "text-ink" : "text-ink-2"}`}
            >
              <span>{option.label}</span>
              <span className={selected ? "text-pen-1-text" : "invisible"}>
                <CheckIcon className="size-3.5" />
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
