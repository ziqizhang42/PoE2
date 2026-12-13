import { ToggleChip } from "../../ui/toggle-chip.tsx";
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
