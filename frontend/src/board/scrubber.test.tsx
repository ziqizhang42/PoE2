import { fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { allSquares, formatSquare, parseSquare, STANDARD_VARIANT, type Square } from "@poe2/rules";

import { progression } from "./progression.ts";
import { Scrubber } from "./scrubber.tsx";

function squares(notation: readonly string[]): readonly Square[] {
  return notation.map((text) => {
    const square = parseSquare(text);
    if (square === null) {
      throw new RangeError(text);
    }
    return square;
  });
}

const MOVES = squares(["d4", "a1", "d5", "a2"]);
/** Five positions, so on a 100 px strip each ply's column is 20 px wide. */
const EVALUATIONS = [0, 2, -3, null, 5];

type Props = ComponentProps<typeof Scrubber>;

function renderScrubber(overrides: Partial<Props> = {}) {
  const onSeek = vi.fn<(ply: number) => void>();
  const moves = overrides.moves ?? MOVES;
  render(
    <Scrubber
      progression={progression(moves, STANDARD_VARIANT)}
      moves={moves}
      ply={moves.length}
      boardFull={false}
      completeScoreTimeline
      evaluations={EVALUATIONS}
      onSeek={onSeek}
      {...overrides}
    />,
  );
  return onSeek;
}

const strip = (): HTMLElement => screen.getByTestId("strip-pointer");
const note = (): HTMLElement | null => screen.queryByTestId("ply-note");

function hover(clientX: number): void {
  fireEvent.pointerMove(strip(), { clientX, pointerType: "mouse" });
}

describe("Scrubber", () => {
  beforeEach(() => {
    // jsdom lays nothing out: give the strip a width to point along.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      DOMRect.fromRect({ x: 0, y: 0, width: 100, height: 30 }),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("with the mouse", () => {
    it("names the move into the position it rests on, and that position's evaluation", () => {
      const onSeek = renderScrubber();

      hover(50);
      expect(note()).toHaveTextContent("Move 2 a1 · −1.5");
      expect(screen.getByText("a1")).toHaveClass("text-pen-2-text");

      hover(30);
      expect(note()).toHaveTextContent("Move 1 d4 · +1");
      expect(screen.getByText("d4")).toHaveClass("text-pen-1-text");

      hover(5);
      expect(note()).toHaveTextContent("Start · 0");

      hover(70);
      expect(note()).toHaveTextContent("Move 3 d5 · not analyzed yet");

      // Only looking: the position stays where it was.
      expect(onSeek).not.toHaveBeenCalled();
    });

    it("reads each position's value for whoever it says, position by position", () => {
      renderScrubber({ evaluationViewerAt: (ply) => (ply % 2 === 0 ? 1 : 2) });

      // After one move Player 2 is to move, a point behind.
      hover(30);
      expect(note()).toHaveTextContent("Move 1 d4 · −1");
      // After two, Player 1 is to move, a point and a half behind.
      hover(50);
      expect(note()).toHaveTextContent("Move 2 a1 · −1.5");
      // The value still takes the leader's colour.
      expect(screen.getByText("−1.5")).toHaveClass("text-pen-2-text");
      expect(screen.getByRole("slider", { name: "Position after ply" })).toHaveAttribute(
        "aria-valuetext",
        "Ply 4 of 4, engine evaluation +2.5, advantage blue",
      );
    });

    it("draws the point it rests on larger, and lets it go when it leaves", () => {
      renderScrubber();
      const point = (ply: number): Element | null =>
        document.querySelector(`[data-ply="${String(ply)}"]`);

      hover(50);
      expect(point(2)).toHaveClass("size-2.5");
      expect(point(1)).toHaveClass("size-1.5");

      fireEvent.pointerLeave(strip(), { pointerType: "mouse" });
      expect(note()).toBeNull();
      expect(point(2)).toHaveClass("size-1.5");
    });

    it("moves to the position it presses on, and along with a drag", () => {
      const onSeek = renderScrubber();

      fireEvent.pointerDown(strip(), { clientX: 30, button: 0, pointerType: "mouse" });
      expect(onSeek).toHaveBeenLastCalledWith(1);
      // Focus goes to the slider, as a native one would take it, so the arrows carry on.
      expect(screen.getByRole("slider", { name: "Position after ply" })).toHaveFocus();

      fireEvent.pointerMove(strip(), { clientX: 50, pointerType: "mouse" });
      expect(onSeek).toHaveBeenLastCalledWith(2);
      expect(note()).toHaveTextContent("Move 2 a1");

      fireEvent.pointerUp(strip(), { clientX: 50, pointerType: "mouse" });
      hover(70);
      expect(onSeek).toHaveBeenCalledTimes(2);
    });

    it("leaves the other buttons alone", () => {
      const onSeek = renderScrubber();

      fireEvent.pointerDown(strip(), { clientX: 30, button: 2, pointerType: "mouse" });

      expect(onSeek).not.toHaveBeenCalled();
    });

    it("names nothing past the last move, and goes no further than it", () => {
      // The live game's axis runs on to the move that fills the board.
      const onSeek = renderScrubber({ evaluations: null, axisFinalPly: 9, ply: 2 });

      hover(25);
      expect(note()).toHaveTextContent(/^Move 2 a1 · /u);

      hover(75);
      expect(note()).toBeNull();

      fireEvent.pointerDown(strip(), { clientX: 75, button: 0, pointerType: "mouse" });
      expect(onSeek).toHaveBeenLastCalledWith(4);
    });

    it("gives the score lead when there is no evaluation, and a level one as level", () => {
      renderScrubber({ evaluations: null });

      hover(5);
      expect(note()).toHaveTextContent(/^Start · (level|[+−][\d0.5]+)$/u);
      hover(90);
      expect(note()).toHaveTextContent(/^Move 4 a2 · (level|[+−][\d0.5]+)$/u);
    });
  });

  describe("with a finger", () => {
    function touch(
      type: "pointerDown" | "pointerMove" | "pointerUp" | "pointerCancel",
      clientX: number,
      clientY = 15,
    ) {
      fireEvent[type](strip(), { clientX, clientY, pointerType: "touch", pointerId: 7 });
    }

    it("names and moves once it drags along the strip, and lets go with the finger", () => {
      const onSeek = renderScrubber();

      touch("pointerDown", 30);
      expect(note()).toBeNull();
      expect(onSeek).not.toHaveBeenCalled();

      touch("pointerMove", 50);
      expect(note()).toHaveTextContent("Move 2 a1 · −1.5");
      expect(onSeek).toHaveBeenLastCalledWith(2);

      touch("pointerUp", 50);
      expect(note()).toBeNull();
      expect(onSeek).toHaveBeenCalledTimes(1);
    });

    it("moves to the position a tap touches", () => {
      const onSeek = renderScrubber();

      touch("pointerDown", 70);
      touch("pointerUp", 70);

      expect(onSeek).toHaveBeenCalledExactlyOnceWith(3);
      expect(note()).toBeNull();
    });

    it("stays put when the page takes the finger to scroll", () => {
      const onSeek = renderScrubber();

      // The browser sends a move or two before it decides the page scrolls.
      touch("pointerDown", 30, 15);
      touch("pointerMove", 32, 5);
      expect(note()).toBeNull();
      touch("pointerCancel", 32, 5);

      expect(onSeek).not.toHaveBeenCalled();
      expect(note()).toBeNull();
    });

    it("takes a finger lifted after an upward or downward slide for neither a tap nor a drag", () => {
      // The page could not scroll, so the browser left the slide to the strip.
      const onSeek = renderScrubber();

      touch("pointerDown", 30, 25);
      touch("pointerMove", 31, 5);
      touch("pointerUp", 31, 5);

      expect(onSeek).not.toHaveBeenCalled();
    });
  });

  describe("its description", () => {
    it("shows the opening position before anything is played", () => {
      renderScrubber({ moves: [], evaluations: null, completeScoreTimeline: false });

      expect(screen.getByRole("img")).toHaveAccessibleName(/No moves played yet/u);
    });

    it("reports a finished game's own margin", () => {
      const full = squares(allSquares().map(formatSquare));
      renderScrubber({ moves: full, evaluations: null, boardFull: true });

      expect(screen.getByRole("img")).toHaveAccessibleName(/Player 1 finished ahead by 34.5/u);
    });

    it("does not turn an early resignation into a full-board result", () => {
      renderScrubber({ moves: squares(["d4", "a1"]), evaluations: null });

      expect(screen.getByRole("img")).toHaveAccessibleName(/after move 2/u);
      expect(screen.getByRole("img")).not.toHaveAccessibleName(/finished ahead|board full/u);
    });
  });
});
