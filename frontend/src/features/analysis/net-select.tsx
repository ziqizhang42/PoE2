import type { Search } from "@poe2/engine-wasm";
import { useId } from "react";

import { Select } from "../../ui/select.tsx";
import { CHIP_GROUP } from "../../ui/toggle-chip.tsx";
import { engineNet, SEARCH_NETS } from "./engine-nets.ts";

const NET_OPTIONS = {
  minimax: SEARCH_NETS.minimax.map((net) => ({ value: net.name, label: net.label })),
  mcts: SEARCH_NETS.mcts.map((net) => ({ value: net.name, label: net.label })),
};

/**
 * A search's net, from a drop-down of those it offers, strongest first. Among
 * chips it sits in a pill of its own with its label, "Net", and is drawn as a
 * chosen chip; given `labelledBy`, a heading beside it, it is a plain field.
 */
export function NetSelect({
  search,
  net,
  labelledBy,
  describedBy,
  onChange,
}: {
  readonly search: Search;
  readonly net: string;
  readonly labelledBy?: string;
  readonly describedBy?: string;
  readonly onChange: (net: string) => void;
}) {
  const labelId = useId();
  const chosen = engineNet(net, search).name;
  const options = NET_OPTIONS[search];
  const described = describedBy === undefined ? {} : { describedBy };

  if (labelledBy !== undefined) {
    return (
      <Select
        value={chosen}
        options={options}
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
        options={options}
        labelledBy={labelId}
        look="chip"
        align="end"
        onChange={onChange}
        {...described}
      />
    </div>
  );
}
