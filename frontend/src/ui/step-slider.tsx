import { useId, type CSSProperties } from "react";

/** A labelled slider over a fixed list of stops, showing the chosen one beside its label. */
export function StepSlider({
  label,
  note,
  index,
  maximum,
  visibleValue,
  accessibleValue,
  ends,
  onChange,
}: {
  readonly label: string;
  readonly note?: string;
  readonly index: number;
  readonly maximum: number;
  readonly visibleValue: string;
  readonly accessibleValue: string;
  readonly ends: readonly [string, string];
  readonly onChange: (index: number) => void;
}) {
  const inputId = useId();
  const noteId = useId();
  const sliderStyle = {
    "--slider-position": `${String((index / maximum) * 100)}%`,
  } as CSSProperties;

  return (
    <section className="rounded-md border border-line bg-sunken px-4 py-4 sm:px-5">
      <div className="flex items-baseline justify-between gap-4">
        <label htmlFor={inputId} className="font-display text-sm font-semibold text-ink">
          {label}
        </label>
        <output
          htmlFor={inputId}
          className="num shrink-0 rounded-full bg-surface px-2.5 py-1 text-xs font-semibold text-ink"
        >
          {visibleValue}
        </output>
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
        className="settings-slider mt-4 w-full"
      />
      <div aria-hidden="true" className="mt-2 flex justify-between text-xs text-ink-3">
        <span>{ends[0]}</span>
        <span>{ends[1]}</span>
      </div>
    </section>
  );
}
