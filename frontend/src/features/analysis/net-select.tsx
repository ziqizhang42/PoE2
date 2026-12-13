import { useId } from "react";

import { ChevronDownIcon } from "../../ui/icons.tsx";
import { CHIP_GROUP } from "../../ui/toggle-chip.tsx";
import { ENGINE_NETS, engineNet } from "./engine-nets.ts";

/**
 * Minimax's net as a drop-down, strongest first, in a pill like a chip group
 * and drawn as its chosen chip. Its label, "Net", shows inside the pill unless
 * a heading beside it already says so. How strong the chosen net is,
 * `engineNet(net).strength`, goes where `describedBy` points.
 */
export function NetSelect({
  net,
  labelled = "inside",
  describedBy,
  onChange,
}: {
  readonly net: string;
  readonly labelled?: "inside" | "hidden";
  readonly describedBy?: string;
  readonly onChange: (net: string) => void;
}) {
  const selectId = useId();

  return (
    <div className={`${CHIP_GROUP} shrink-0 items-center`}>
      <label
        htmlFor={selectId}
        className={labelled === "inside" ? "pr-1 pl-3 text-xs font-medium text-ink-3" : "sr-only"}
      >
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
