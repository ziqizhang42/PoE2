import {
  describeTransportFailure,
  UNEXPECTED_FAILURE,
  type FailedCommand,
} from "../command-failure.ts";

export function describeCommandFailure(result: FailedCommand): string {
  return describeTransportFailure(result.failure, "lobby") ?? describeRejection(result);
}

function describeRejection(result: FailedCommand): string {
  switch (result.code) {
    case "game_not_found":
      return "That game is gone.";
    case "game_not_waiting":
      return "Someone else joined first.";
    case "cannot_join_own_game":
      return "You can't join your own game.";
    case "not_lobby_owner":
      return "Only the player who opened a game can cancel it.";
    case "not_a_player":
      return "You're not in that game.";
    case "lobby_already_open":
      return "You already have an open game. Cancel it first.";
    case "rated_requires_clock":
      return "Rated games need a clock.";
    case "rate_limited":
      return "Too many requests. Wait a moment and try again.";
    case "invalid_message":
    case "internal_error":
      return "The server refused that.";
    default:
      return result.message ?? UNEXPECTED_FAILURE;
  }
}
