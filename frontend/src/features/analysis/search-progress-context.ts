import { createContext, useContext } from "react";

import type { Player } from "@poe2/rules";

import {
  DEFAULT_SEARCH_PROGRESS_STYLE,
  type SearchMotion,
  type SearchProgressStyle,
} from "./search-motion.ts";

/**
 * Each bar takes the colour of the side to move, as the selected line does.
 * Set on the card, as `--search-pen`.
 */
export const SEARCH_TONE: Record<Player, string> = {
  1: "[--search-pen:var(--pen-1)]",
  2: "[--search-pen:var(--pen-2)]",
};

interface SearchProgressValue {
  readonly style: SearchProgressStyle;
  readonly motion: SearchMotion | null;
}

/** Given by the Engine card to what it holds, so the ring can sit by the value. */
export const SearchProgressContext = createContext<SearchProgressValue>({
  style: DEFAULT_SEARCH_PROGRESS_STYLE,
  motion: null,
});

export function useSearchProgress(): SearchProgressValue {
  return useContext(SearchProgressContext);
}
