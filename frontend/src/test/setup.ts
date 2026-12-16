import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

import { DEFAULT_HALF_POINT_STYLE, setHalfPointStyle } from "../board/half-points.ts";
import { ENGINE_SETTINGS_STORAGE_KEY } from "../features/analysis/analysis-settings.ts";
import { BOARD_MARKS_STORAGE_KEY } from "../features/board-marks/board-marks.ts";
import { BOT_GAMES_STORAGE_KEY, BOT_SETUP_STORAGE_KEY } from "../features/bot/bot-game-storage.ts";
import { DISPLAY_SETTINGS_STORAGE_KEY } from "../features/display-settings/display-settings.ts";
import { MOVE_TREES_STORAGE_KEY } from "../features/move-tree/move-tree-storage.ts";

// jsdom has no pointer capture, which the strips under the board take on a press.
Element.prototype.setPointerCapture ??= () => {};
// Nor scrolling, which a new page does to start at its top.
window.scrollTo = () => {};

const INITIAL_TITLE = document.title;

afterEach(() => {
  cleanup();
  window.history.pushState({}, "", "/");
  delete document.documentElement.dataset["theme"];
  window.localStorage?.removeItem(ENGINE_SETTINGS_STORAGE_KEY);
  window.localStorage?.removeItem(MOVE_TREES_STORAGE_KEY);
  window.localStorage?.removeItem(BOARD_MARKS_STORAGE_KEY);
  window.localStorage?.removeItem(DISPLAY_SETTINGS_STORAGE_KEY);
  window.localStorage?.removeItem(BOT_GAMES_STORAGE_KEY);
  window.localStorage?.removeItem(BOT_SETUP_STORAGE_KEY);
  document.title = INITIAL_TITLE;
  setHalfPointStyle(DEFAULT_HALF_POINT_STYLE);
});
