import { PLAYER_TWO_HANDICAP_HALF_POINTS } from "@poe2/rules";

import { LeadLine, ScoreBlobs } from "../../board/score-blobs.tsx";
import { Scrubber } from "../../board/scrubber.tsx";
import { useDisplaySettings } from "../display-settings/display-settings-context.ts";
import { timelineLook } from "../display-settings/display-settings.ts";
import { Button } from "../../ui/button.tsx";
import { DemoBoard } from "./demo-board.tsx";
import { DEMO_MOVES } from "./demo-record.ts";
import { useDemoPlayback } from "./use-demo-playback.ts";

/** Playback whose board, scores, and result are all derived from the demo record. */
export function Demonstration() {
  const playback = useDemoPlayback();
  const { frame } = playback;
  const look = timelineLook(useDisplaySettings().settings);

  const scores = frame.scores;

  return (
    <section className="contents" aria-labelledby="demo-title">
      <div className="mx-auto w-full max-w-[480px]">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="demo-title" className="font-display text-lg font-semibold tracking-tight">
            Sample game
          </h2>

          <div className="flex">
            {playback.finished ? (
              <Button variant="surface" size="sm" onClick={playback.replay}>
                Watch again
              </Button>
            ) : playback.playing ? (
              <Button variant="surface" size="sm" onClick={playback.pause}>
                Pause
              </Button>
            ) : (
              <Button variant="surface" size="sm" onClick={playback.play}>
                Play
              </Button>
            )}
          </div>
        </div>
        <DemoBoard frame={frame} />
      </div>
      <div className="grid items-center gap-6 border-t border-line pt-6 lg:col-span-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,480px)] lg:gap-12">
        <div className="min-w-0">
          <Scrubber
            progression={playback.script.progression}
            moves={DEMO_MOVES}
            ply={playback.ply}
            boardFull={false}
            onSeek={playback.seek}
            look={look}
          />
        </div>

        <div className="min-w-0">
          <ScoreBlobs scores={scores} handicapHalfPoints={PLAYER_TWO_HANDICAP_HALF_POINTS} />
          <LeadLine
            scores={scores}
            handicapHalfPoints={PLAYER_TWO_HANDICAP_HALF_POINTS}
            finished={playback.finished}
          />
        </div>
      </div>
    </section>
  );
}
