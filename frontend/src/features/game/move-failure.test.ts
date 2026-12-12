import { describe, expect, it } from "vitest";

import { rejectedCommand, REQUEST_ID } from "../../test/fakes.ts";
import type { FailedCommand } from "../command-failure.ts";
import {
  describeMoveFailure,
  describeReadyConfirmationFailure,
  describeWithdrawalFailure,
} from "./move-failure.ts";

function transport(failure: FailedCommand["failure"]): FailedCommand {
  return { ok: false, requestId: REQUEST_ID, failure, code: null, message: null };
}

describe("describeMoveFailure", () => {
  it("explains each way the server can refuse a move", () => {
    expect(describeMoveFailure(rejectedCommand("stale_game"))).toContain("position changed");
    expect(describeMoveFailure(rejectedCommand("occupied"))).toContain("already taken");
    expect(describeMoveFailure(rejectedCommand("not_your_turn"))).toContain("wasn't your turn");
    expect(describeMoveFailure(rejectedCommand("game_over"))).toContain("already over");
    expect(describeMoveFailure(rejectedCommand("not_a_player"))).toContain("not in this game");
  });

  it("states a refused move as settled, because the server decided it", () => {
    for (const code of ["stale_game", "occupied", "not_your_turn", "game_over"] as const) {
      expect(describeMoveFailure(rejectedCommand(code))).not.toMatch(/whether it went through/);
    }
  });

  it("only promises nothing happened when nothing was sent", () => {
    expect(describeMoveFailure(transport("not_connected"))).toContain("nothing was sent");
  });

  it("leaves a lost answer or a timeout unknown rather than claiming a no-op", () => {
    for (const failure of ["connection_lost", "timed_out"] as const) {
      const message = describeMoveFailure(transport(failure));

      expect(message).toContain("whether it went through");
      expect(message).toContain("Check the board");
      expect(message).not.toMatch(/nothing was (played|changed|sent)/);
    }
  });
});

describe("non-move game commands", () => {
  it("never calls another command a move", () => {
    expect(describeWithdrawalFailure(rejectedCommand("rate_limited"))).toContain("Too many");
    expect(describeWithdrawalFailure(rejectedCommand("rate_limited"))).not.toMatch(/move/u);
    expect(describeReadyConfirmationFailure(rejectedCommand("internal_error"))).not.toMatch(
      /move/u,
    );
  });

  it("describes a stale confirmation as an old ready check", () => {
    expect(describeReadyConfirmationFailure(rejectedCommand("stale_game"))).toContain(
      "newer ready check",
    );
    expect(describeWithdrawalFailure(rejectedCommand("stale_game"))).not.toContain("ready check");
  });
});
