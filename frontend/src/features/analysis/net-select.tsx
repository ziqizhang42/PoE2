import { useId } from "react";

import { Select } from "../../ui/select.tsx";
import { CHIP_GROUP } from "../../ui/toggle-chip.tsx";
import { ENGINE_NETS, engineNet } from "./engine-nets.ts";

const NET_OPTIONS = ENGINE_NETS.map((net) => ({ value: net.name, label: net.label }));

/**
 * Minimax's net, from a drop-down of those offered, strongest first. Among
 * chips it sits in a pill of its own with its label, "Net", and is drawn as a
 * chosen chip; given `labelledBy`, a heading beside it, it is a plain field.
 */
export function NetSelect({
  net,
  labelledBy,
  describedBy,
  onChange,
}: {
  readonly net: string;
  readonly labelledBy?: string;
  readonly describedBy?: string;
  readonly onChange: (net: string) => void;
}) {
  const labelId = useId();
  const chosen = engineNet(net).name;
  const described = describedBy === undefined ? {} : { describedBy };

  if (labelledBy !== undefined) {
    return (
      <Select
        value={chosen}
        options={NET_OPTIONS}
        labelledBy={labelledBy}
        align="end"
        onChange={onChange}
        {...described}
      />
    );
  }
  return (
    <div className={`${CHIP_GROUP} shrink-0 items-center`}>
      <span id={labelId} className="pr-1 pl-3 text-xs font-medium text-ink-3">
        Net
      </span>
      <Select
        value={chosen}
        options={NET_OPTIONS}
        labelledBy={labelId}
        look="chip"
        align="end"
        onChange={onChange}
        {...described}
      />
    </div>
  );
}
