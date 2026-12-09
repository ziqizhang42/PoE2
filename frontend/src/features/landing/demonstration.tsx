import { CELL_COUNT, PLAYER_TWO_HANDICAP_HALF_POINTS } from "@poe2/rules";

import { LeadLine, ScoreBlobs } from "../../board/score-blobs.tsx";
import { Scrubber } from "../../board/scrubber.tsx";
import { useDisplaySettings } from "../display-settings/display-settings-context.ts";
import { timelineLook } from "../display-settings/display-settings.ts";
import { Button } from "../../ui/button.tsx";
import { CARD, EYEBROW } from "../../ui/classes.ts";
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
    <section className={CARD} aria-labelledby="demo-title">
      <p className={EYEBROW}>Sample game</p>
      <h2 id="demo-title" className="mb-3 font-display text-lg font-semibold tracking-tight">
        Watch a full game, scored move by move
      </h2>

      <DemoBoard frame={frame} />

      <div className="mt-4">
        <Scrubber
          progression={playback.script.progression}
          moves={DEMO_MOVES}
          ply={playback.ply}
          boardFull={false}
          onSeek={playback.seek}
          look={look}
        />
      </div>

      <div className="mt-4 border-t border-line pt-3">
        <ScoreBlobs scores={scores} handicapHalfPoints={PLAYER_TWO_HANDICAP_HALF_POINTS} />
        <LeadLine
          scores={scores}
          handicapHalfPoints={PLAYER_TWO_HANDICAP_HALF_POINTS}
          finished={playback.finished}
          detail={`move ${String(playback.ply)} of ${String(CELL_COUNT)}`}
        />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {playback.finished ? (
          <Button variant="surface" size="sm" onClick={playback.replay}>
            Watch it again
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
    </section>
  );
}
