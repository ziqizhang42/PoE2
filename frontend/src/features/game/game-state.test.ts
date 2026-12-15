import { describe, expect, it } from "vitest";
import { PLAYER_TWO, PLAYER_TWO_HANDICAP_HALF_POINTS } from "@poe2/rules";

import {
  activeGame,
  finishedGame,
  playedGame,
  timedOutGame,
  USER_ONE,
  USER_TWO,
  waitingGame,
} from "../../test/fakes.ts";
import { describeStanding, marginReadout, moveGate, opponentOf, seatOf } from "./game-state.ts";

const THIRD_PARTY = { id: "0f0f0f0f-0000-4000-8000-000000000000", username: "Nobody" };

describe("seatOf", () => {
  it("finds the viewer's seat, and reports none for anyone else", () => {
    const game = activeGame();

    expect(seatOf(game, USER_ONE)).toBe(1);
    expect(seatOf(game, USER_TWO)).toBe(2);
    expect(seatOf(game, THIRD_PARTY)).toBeNull();
  });

  it("has no second seat while a lobby is still waiting", () => {
    expect(seatOf(waitingGame(), USER_TWO)).toBeNull();
    expect(opponentOf(waitingGame(), 1)).toBeNull();
  });

  it("uses creatorSeat for a waiting owner rather than the storage slot", () => {
    const game = waitingGame(undefined, USER_ONE, PLAYER_TWO);

    expect(seatOf(game, USER_ONE)).toBe(2);
    expect(opponentOf(game, 2)).toBeNull();
  });
});

describe("describeStanding", () => {
  it("says nobody has joined a waiting game", () => {
    expect(describeStanding(waitingGame(), 1).title).toBe("Waiting for an opponent");
  });

  it("reads the turn from the snapshot, for both seats", () => {
    const game = activeGame();

    expect(describeStanding(game, 1).title).toBe("Your turn");
    expect(describeStanding(game, 2).title).toBe(`${USER_ONE.username}'s turn`);
  });

  it("names the opponent's last move so it need not be seen", () => {
    const game = playedGame(["d4"]);

    expect(describeStanding(game, 2).title).toBe("Your turn");
    expect(describeStanding(game, 2).detail).toContain(`${USER_ONE.username} played d4`);
  });

  it("states the result from the viewer's own side", () => {
    const game = finishedGame();

    expect(describeStanding(game, 1).title).toBe("You won by 33");
    expect(describeStanding(game, 2).title).toBe("You lost by 33");
  });

  it("calls a full board left level a draw, for both seats", () => {
    const game = finishedGame();
    if (game.status !== "finished") {
      throw new Error("expected a finished game");
    }
    const drawn = { ...game, outcome: { ...game.outcome, winner: null } };

    expect(describeStanding(drawn, 1).title).toBe("Draw");
    expect(describeStanding(drawn, 2).title).toBe("Draw");
  });

  it("says when a clock ran out, from either side", () => {
    expect(describeStanding(timedOutGame(), 2).title).toBe("You won on time");
    expect(describeStanding(timedOutGame(), 1).title).toBe("You lost on time");
  });
});

describe("moveGate", () => {
  it("allows a move only when the snapshot, the seat and the connection all agree", () => {
    expect(moveGate(activeGame(), 1, true, false)).toStrictEqual({ allowed: true });
  });

  it("refuses before the game starts, after it ends, offline, out of turn, and mid-move", () => {
    expect(moveGate(waitingGame(), 1, true, false).allowed).toBe(false);
    expect(moveGate(finishedGame(), 1, true, false).allowed).toBe(false);
    expect(moveGate(activeGame(), 1, false, false).allowed).toBe(false);
    expect(moveGate(activeGame(), 2, true, false).allowed).toBe(false);
    expect(moveGate(activeGame(), 1, true, true).allowed).toBe(false);
  });
});

describe("marginReadout", () => {
  it("counts the handicap, so an even board still has Player 2 ahead", () => {
    const readout = marginReadout(
      { playerOne: 10, playerTwo: 10 },
      PLAYER_TWO_HANDICAP_HALF_POINTS,
    );

    expect(readout.leader).toBe(2);
    expect(readout.lead).toBe("7");
  });

  it("gives Player 1 the lead only past seven raw points, and nobody at exactly seven", () => {
    expect(
      marginReadout({ playerOne: 18, playerTwo: 10 }, PLAYER_TWO_HANDICAP_HALF_POINTS),
    ).toEqual({ leader: 1, lead: "1", halfPoints: 2 });
    expect(
      marginReadout({ playerOne: 17, playerTwo: 10 }, PLAYER_TWO_HANDICAP_HALF_POINTS),
    ).toEqual({ leader: null, lead: "0", halfPoints: 0 });
    expect(
      marginReadout({ playerOne: 16, playerTwo: 10 }, PLAYER_TWO_HANDICAP_HALF_POINTS).leader,
    ).toBe(2);
  });

  it("writes a half-point handicap's half", () => {
    expect(marginReadout({ playerOne: 16, playerTwo: 10 }, 11).lead).toBe("0.5");
  });
});
