import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import {
  CANDIDATE_COUNTS,
  MCTS_CANDIDATE_COUNTS,
  MCTS_LINE_SHARES,
  type MctsCandidateCount,
  type MctsLineShare,
} from "../features/analysis/analysis-settings.ts";

/** The engine settings' candidate lines button, named by its row and what it shows. */
export function candidateLinesButton(): HTMLElement {
  return screen.getByRole("button", { name: /^Candidate lines/u });
}

/** Opens the candidate lines panel, if it is closed, and moves its sliders to `count` and `share`. */
export async function chooseCandidateLines({
  count,
  share,
}: {
  /** One of the open slider's counts: minimax's, or MCTS's, which go on past 5. */
  readonly count?: MctsCandidateCount;
  readonly share?: MctsLineShare;
}): Promise<void> {
  const button = candidateLinesButton();
  if (button.getAttribute("aria-expanded") !== "true") {
    await userEvent.click(button);
  }
  if (count !== undefined) {
    const slider = screen.getByRole<HTMLInputElement>("slider", { name: "Lines" });
    const counts: readonly number[] =
      Number(slider.max) === CANDIDATE_COUNTS.length - 1 ? CANDIDATE_COUNTS : MCTS_CANDIDATE_COUNTS;
    if (!counts.includes(count)) {
      throw new Error(`The Lines slider offers no ${String(count)}.`);
    }
    fireEvent.change(slider, { target: { value: String(counts.indexOf(count)) } });
  }
  if (share !== undefined) {
    fireEvent.change(screen.getByRole("slider", { name: "Sims" }), {
      target: { value: String(MCTS_LINE_SHARES.indexOf(share)) },
    });
  }
}
