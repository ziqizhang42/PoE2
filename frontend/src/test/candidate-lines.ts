import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import {
  CANDIDATE_COUNTS,
  MCTS_LINE_SHARES,
  type CandidateCount,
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
  readonly count?: CandidateCount;
  readonly share?: MctsLineShare;
}): Promise<void> {
  const button = candidateLinesButton();
  if (button.getAttribute("aria-expanded") !== "true") {
    await userEvent.click(button);
  }
  if (count !== undefined) {
    fireEvent.change(screen.getByRole("slider", { name: "Lines" }), {
      target: { value: String(CANDIDATE_COUNTS.indexOf(count)) },
    });
  }
  if (share !== undefined) {
    fireEvent.change(screen.getByRole("slider", { name: "Sims" }), {
      target: { value: String(MCTS_LINE_SHARES.indexOf(share)) },
    });
  }
}
