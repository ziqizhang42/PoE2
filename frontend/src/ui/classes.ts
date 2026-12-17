export const SHELL = "mx-auto w-full max-w-[1520px] px-4 sm:px-6";

export const CARD = "rounded-lg border border-card-line bg-surface p-4 shadow-lift sm:p-6";
export const CARD_TITLE =
  "mb-3 flex items-baseline justify-between gap-3 font-display text-sm font-semibold text-ink";

/* Persimmon as text takes `--pen-2-text`: `--pen-2` is a fill, and is only
   3.1:1 against the light field. */
export const EYEBROW = "mb-3 text-sm font-medium text-pen-2-text";
export const HERO =
  "mb-6 font-display text-[clamp(2.25rem,4.6vw,4.5rem)] leading-[1.07] font-semibold tracking-[-0.045em]";
export const H_XL = "mb-3 font-display text-xl font-medium tracking-tight sm:text-2xl";
export const H_LG = "mb-2 font-display text-lg font-semibold tracking-tight";

export const LEDE = "mb-3 max-w-[27em] text-[1.125rem] leading-relaxed text-ink-2";
export const NOTE = "max-w-[38em] text-sm leading-relaxed text-ink-2";
export const HINT = "mt-3 text-xs leading-relaxed text-ink-3";

export const STACK = "grid content-start gap-4 [&>*]:min-w-0";
export const TWO_UP = "grid items-start gap-6 py-8 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]";
export const ASIDE_UP = "grid items-start gap-6 py-8 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]";

export const TABLE_SCROLL = "thin-scroll -mx-2.5 overflow-x-auto px-2.5";
export const TABLE = "w-full border-separate border-spacing-0 text-sm";
export const TH =
  "px-0 pt-0 pr-3 pb-2.5 text-left text-xs font-medium whitespace-nowrap text-ink-3";
export const TD = "border-t border-line px-0 py-3 pr-3 align-middle";

/** A round, outlined button that holds only an icon. */
export const ICON_BUTTON =
  "flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pen-1";
export const ICON_BUTTON_IDLE =
  "border-line bg-transparent text-ink-2 hover:bg-sunken hover:text-ink";
export const ICON_BUTTON_OPEN = "selected-control border-pen-1";

/** One group of choices inside a settings dialog. */
export const DIALOG_SECTION = "rounded-md border border-line bg-sunken px-4 py-4 sm:px-5";
export const DIALOG_SECTION_TITLE = "font-display text-sm font-semibold text-ink";
export const DIALOG_SECTION_NOTE = "mt-1 text-xs leading-relaxed text-ink-3";
