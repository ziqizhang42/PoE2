import { useId, type CSSProperties, type ReactNode } from "react";

/**
 * A labelled slider over a fixed list of stops, showing the chosen one beside
 * its label. `control`, such as a choice of what the slider counts, sits
 * beside the chosen stop, and `footer` under the slider. `accent` colours the
 * fill and thumb, and `halo` rings the thumb in it.
 */
export function StepSlider({
  label,
  control,
  note,
  index,
  maximum,
  visibleValue,
  accessibleValue,
  ends,
  footer,
  accent,
  halo = false,
  onChange,
}: {
  readonly label: string;
  readonly control?: ReactNode;
  readonly note?: string;
  readonly index: number;
  readonly maximum: number;
  readonly visibleValue: string;
  readonly accessibleValue: string;
  readonly ends: readonly [string, string];
  readonly footer?: ReactNode;
  /** A CSS colour, such as `var(--tier-5)`. */
  readonly accent?: string;
  readonly halo?: boolean;
  readonly onChange: (index: number) => void;
}) {
  const inputId = useId();
  const noteId = useId();
  const sliderStyle = {
    "--slider-position": `${String((index / maximum) * 100)}%`,
    ...(accent === undefined ? {} : { "--slider-fill": accent }),
  } as CSSProperties;

  return (
    <section className="rounded-md border border-line bg-sunken px-4 py-4 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <label htmlFor={inputId} className="font-display text-sm font-semibold text-ink">
          {label}
        </label>
        {/* The control and the value wrap under the label together. */}
        <div className="flex shrink-0 items-center gap-2">
          {control}
          <output
            htmlFor={inputId}
            className="num shrink-0 rounded-full bg-surface px-2.5 py-1 text-xs font-semibold text-ink"
          >
            {visibleValue}
          </output>
        </div>
      </div>
      {note === undefined ? null : (
        <p id={noteId} className="mt-1 text-xs leading-relaxed text-ink-3">
          {note}
        </p>
      )}
      <input
        id={inputId}
        type="range"
        min={0}
        max={maximum}
        step={1}
        value={index}
        aria-valuetext={accessibleValue}
        {...(note === undefined ? {} : { "aria-describedby": noteId })}
        style={sliderStyle}
        onChange={(event) => {
          onChange(event.currentTarget.valueAsNumber);
        }}
        className={`settings-slider mt-4 w-full${halo ? " slider-halo" : ""}`}
      />
      <div aria-hidden="true" className="mt-2 flex justify-between text-xs text-ink-3">
        <span>{ends[0]}</span>
        <span>{ends[1]}</span>
      </div>
      {footer}
    </section>
  );
}
