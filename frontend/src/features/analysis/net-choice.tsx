import { useId } from "react";

import { ChevronDownIcon } from "../../ui/icons.tsx";
import { CHIP_GROUP, ToggleChip } from "../../ui/toggle-chip.tsx";
import { ENGINE_NETS, engineNet } from "./engine-nets.ts";

/**
 * Minimax's net: a chip for each net offered, strongest first. Where it sits
 * says how strong the chosen one is, from `engineNet(net).strength`.
 */
export function NetChoice({
  name,
  net,
  size = "md",
  className,
  describedBy,
  onChange,
}: {
  /** The radios' name, unique on the page. */
  readonly name: string;
  readonly net: string;
  readonly size?: "md" | "sm";
  readonly className: string;
  readonly describedBy?: string;
  readonly onChange: (net: string) => void;
}) {
  const chosen = engineNet(net).name;

  return (
    <div
      role="radiogroup"
      aria-label="Net"
      {...(describedBy === undefined ? {} : { "aria-describedby": describedBy })}
      className={className}
    >
      {ENGINE_NETS.map((choice) => (
        <ToggleChip
          key={choice.name}
          type="radio"
          size={size}
          name={name}
          label={choice.name}
          checked={chosen === choice.name}
          onChange={() => {
            onChange(choice.name);
          }}
        />
      ))}
    </div>
  );
}

/**
 * Minimax's net as a drop-down, strongest first, in a pill like a chip group
 * and drawn as its chosen chip, so it can sit beside the choice of search.
 */
export function NetSelect({
  net,
  describedBy,
  onChange,
}: {
  readonly net: string;
  readonly describedBy?: string;
  readonly onChange: (net: string) => void;
}) {
  const selectId = useId();

  return (
    <div className={`${CHIP_GROUP} items-center`}>
      <label htmlFor={selectId} className="pr-1 pl-3 text-xs font-medium text-ink-3">
        Net
      </label>
      <span className="relative inline-flex">
        <select
          id={selectId}
          value={engineNet(net).name}
          {...(describedBy === undefined ? {} : { "aria-describedby": describedBy })}
          onChange={(event) => {
            onChange(event.currentTarget.value);
          }}
          className="net-select cursor-pointer appearance-none rounded-full py-1.5 pr-8 pl-4 text-sm font-medium"
        >
          {ENGINE_NETS.map((choice) => (
            <option key={choice.name} value={choice.name}>
              {choice.name}
            </option>
          ))}
        </select>
        <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-pen-1-text">
          <ChevronDownIcon className="size-3.5" />
        </span>
      </span>
    </div>
  );
}
