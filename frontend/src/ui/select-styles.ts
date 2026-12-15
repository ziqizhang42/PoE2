/** How the closed control looks; the list it opens looks the same everywhere. */
export const SELECT_TRIGGER = {
  /** A chosen chip, to sit among chips. */
  chip: "select-chip rounded-full py-1.5 pr-3 pl-4 text-sm font-medium",
  /** A field in a settings section. */
  field:
    "rounded-sm border border-line bg-surface py-2 pr-2.5 pl-3 text-sm font-semibold text-ink hover:border-ink-3",
  /** A small, quiet one beside a title. */
  quiet:
    "rounded-sm border border-line bg-sunken py-1 pr-1.5 pl-2 text-xs text-ink-2 hover:text-ink",
} as const;

/** What every drop-down's closed control shares, whatever it looks like. */
export const SELECT_TRIGGER_BASE =
  "inline-flex cursor-pointer items-center gap-2 whitespace-nowrap transition-[background-color,border-color,color] duration-150 select-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-pen-1 aria-disabled:pointer-events-none aria-disabled:opacity-55";
