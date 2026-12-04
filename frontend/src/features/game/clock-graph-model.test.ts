import { describe, expect, it } from "vitest";

import {
  clockSamples,
  clockScaleMs,
  clockTraceEnd,
  describeClockSamples,
  liveClockTrace,
  liveClockUnavailable,
  replayClockTrace,
  sampleLabel,
  tailPlayer,
  UNTIMED,
  type ClockTrace,
} from "./clock-graph-model.ts";
import {
  activeGame,
  gameReplay,
  timedActiveGame,
  timedOutGame,
  waitingGame,
} from "../../test/fakes.ts";

const TRACE: ClockTrace = {
  initialMs: 300_000,
  afterMoves: [
    { playerOne: 294_000, playerTwo: 300_000 },
    { playerOne: 294_000, playerTwo: 292_000 },
    { playerOne: 287_000, playerTwo: 292_000 },
  ],
  tail: { kind: "live", remainingMs: { playerOne: 287_000, playerTwo: 281_000 } },
};

describe("the remaining-time graph's samples", () => {
  it("starts both clocks at the configured balance and follows every move", () => {
    expect(clockSamples(TRACE)).toEqual([
      { ply: 0, kind: "start", playerOne: 300_000, playerTwo: 300_000 },
      { ply: 1, kind: "move", playerOne: 294_000, playerTwo: 300_000 },
      { ply: 2, kind: "move", playerOne: 294_000, playerTwo: 292_000 },
      { ply: 3, kind: "move", playerOne: 287_000, playerTwo: 292_000 },
      { ply: 4, kind: "live", playerOne: 287_000, playerTwo: 281_000 },
    ]);
  });

  it("draws only the moves reached, and the pending clock only at the end", () => {
    expect(clockSamples(TRACE, 2).map((sample) => sample.kind)).toEqual(["start", "move", "move"]);
    expect(clockSamples(TRACE, 0).map((sample) => sample.kind)).toEqual(["start"]);
  });

  it("keeps a sample's index equal to its ply, which hover lookups rely on", () => {
    for (const [index, sample] of clockSamples(TRACE).entries()) {
      expect(sample.ply).toBe(index);
    }
  });

  it("scales to the whole game, including increments above the starting balance", () => {
    const gained = {
      ...TRACE,
      afterMoves: [...TRACE.afterMoves, { playerOne: 302_000, playerTwo: 292_000 }],
    };

    expect(clockScaleMs(TRACE)).toBe(300_000);
    expect(clockScaleMs(gained)).toBe(302_000);
  });

  it("ends the axis on the move a timeout or resignation interrupted", () => {
    expect(clockTraceEnd(TRACE)).toBe(4);
    expect(clockTraceEnd({ ...TRACE, tail: null })).toBe(3);
  });

  it("moves the clock of whoever was to play next", () => {
    expect(tailPlayer(TRACE)).toBe(2);
    expect(tailPlayer({ ...TRACE, afterMoves: [] })).toBe(1);
  });

  it("labels and describes each kind of sample in words", () => {
    const [start, first] = clockSamples(TRACE);
    const samples = clockSamples(TRACE);

    expect(start === undefined ? null : sampleLabel(start)).toBe("Start");
    expect(first === undefined ? null : sampleLabel(first)).toBe("After move 1");
    expect(describeClockSamples(samples)).toBe("Time left now: Player 1 4:47, Player 2 4:41.");
    expect(describeClockSamples(clockSamples(TRACE, 2))).toBe(
      "Time left after move 2: Player 1 4:54, Player 2 4:52.",
    );
    const stopped: ClockTrace = {
      ...TRACE,
      tail: { kind: "stopped", remainingMs: { playerOne: 287_000, playerTwo: 281_000 } },
    };
    expect(describeClockSamples(clockSamples(stopped))).toBe(
      "Time left when the game ended: Player 1 4:47, Player 2 4:41.",
    );
  });
});

describe("where the graph's clocks come from", () => {
  it("runs a live game's tail on the ticking reading", () => {
    const game = timedActiveGame();
    const trace = liveClockTrace(game, { playerOne: 250_000, playerTwo: 300_000, running: 1 });

    expect(trace).toEqual({
      initialMs: 300_000,
      afterMoves: [],
      tail: { kind: "live", remainingMs: { playerOne: 250_000, playerTwo: 300_000 } },
    });
  });

  it("stops a timed-out game's tail where the clock stopped", () => {
    const trace = liveClockTrace(timedOutGame(), { playerOne: 0, playerTwo: 0, running: null });

    expect(trace?.tail).toEqual({
      kind: "stopped",
      remainingMs: { playerOne: 0, playerTwo: 270_000 },
    });
  });

  it("has nothing to draw for an untimed game", () => {
    expect(liveClockTrace(activeGame(), { playerOne: 0, playerTwo: 0, running: null })).toBe(null);
    expect(replayClockTrace(gameReplay(["d4"]))).toBe(null);
  });

  it("says why a game page cannot draw its clocks", () => {
    expect(liveClockUnavailable(activeGame())).toBe(UNTIMED);
    expect(
      liveClockUnavailable({
        ...waitingGame(),
        timeControl: { kind: "timed", initialMs: 300_000, incrementMs: 0 },
      }),
    ).toBe("The clocks start when the game does.");
    expect(liveClockUnavailable(timedActiveGame())).toBe(null);
  });
});
