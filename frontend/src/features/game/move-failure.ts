import {
  describeTransportFailure,
  UNEXPECTED_FAILURE,
  type FailedCommand,
} from "../command-failure.ts";

/** Server refusals are certain; post-send transport failures remain unknown. */
export function describeMoveFailure(result: FailedCommand): string {
  return describeTransportFailure(result.failure, "game") ?? describeRejection(result);
}

export function describeWithdrawalFailure(result: FailedCommand): string {
  return (
    describeTransportFailure(result.failure, "game") ??
    describeGameActionRejection(result, "withdrawal")
  );
}

export function describeResignationFailure(result: FailedCommand): string {
  return (
    describeTransportFailure(result.failure, "game") ??
    describeGameActionRejection(result, "resignation")
  );
}

export function describeReadyConfirmationFailure(result: FailedCommand): string {
  return (
    describeTransportFailure(result.failure, "game") ??
    describeGameActionRejection(result, "confirmation")
  );
}

export function describeReadyDepartureFailure(result: FailedCommand): string {
  return (
    describeTransportFailure(result.failure, "game") ??
    describeGameActionRejection(result, "departure")
  );
}

function describeRejection(result: FailedCommand): string {
  switch (result.code) {
    case "stale_game":
      return "The position changed before your move arrived. Try again.";
    case "occupied":
      return "That square was already taken.";
    case "not_your_turn":
      return "It wasn't your turn.";
    case "game_over":
      return "This game is already over.";
    case "not_a_player":
      return "You're not in this game.";
    case "game_not_found":
      return "Game not found.";
    case "game_not_ready_check":
      return "The ready check already ended.";
    case "rate_limited":
      return "Too many requests. Wait a moment and try again.";
    case "invalid_message":
    case "internal_error":
      return "The server refused that move.";
    default:
      return result.message ?? UNEXPECTED_FAILURE;
  }
}

type GameAction = "withdrawal" | "resignation" | "confirmation" | "departure";

function describeGameActionRejection(result: FailedCommand, action: GameAction): string {
  switch (result.code) {
    case "game_not_found":
      return "Game not found.";
    case "game_not_waiting":
      return "Someone already joined.";
    case "not_lobby_owner":
      return "Only the player who opened this game can cancel it.";
    case "game_not_ready_check":
      return "The ready check already ended.";
    case "stale_game":
      return action === "confirmation" || action === "departure"
        ? "A newer ready check replaced that one. Try again."
        : "The game changed first. Try again.";
    case "game_over":
      return "This game is already over.";
    case "not_a_player":
      return "You're not in this game.";
    case "rate_limited":
      return "Too many requests. Wait a moment and try again.";
    case "invalid_message":
    case "internal_error":
      return "The server refused that.";
    default:
      return result.message ?? UNEXPECTED_FAILURE;
  }
}
