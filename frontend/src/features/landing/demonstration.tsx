import { useState } from "react";

import { PLAYER_TWO_HANDICAP_HALF_POINTS } from "@poe2/rules";

import { LeadLine, ScoreBlobs } from "../../board/score-blobs.tsx";
import { Scrubber } from "../../board/scrubber.tsx";
import { useDisplaySettings } from "../display-settings/display-settings-context.ts";
import { timelineLook } from "../display-settings/display-settings.ts";
import { ICON_BUTTON, ICON_BUTTON_IDLE, ICON_BUTTON_OPEN } from "../../ui/classes.ts";
import { RestartIcon } from "../../ui/icons.tsx";
import { DemoBoard } from "./demo-board.tsx";
import { DEMO_MOVES } from "./demo-record.ts";
import { useDemoPlayback } from "./use-demo-playback.ts";

/** Playback whose board, scores, and result are all derived from the demo record. */
export function Demonstration() {
  const [fast, setFast] = useState(true);
  const playback = useDemoPlayback(fast);
  const { frame } = playback;
  const look = timelineLook(useDisplaySettings().settings);

  const scores = frame.scores;
  const controls = [
    {
      label: "Pause",
      active: !playback.playing,
      path: "M5 4h5v16H5zM14 4h5v16h-5z",
      action: playback.pause,
    },
    {
      label: "Play",
      active: playback.playing && !fast,
      path: "M6 4v16l14-8z",
      action: () => {
        setFast(false);
        playback.play();
      },
    },
    {
      label: "Fast-forward",
      active: playback.playing && fast,
      path: "M2 5v14l10-7zM12 5v14l10-7z",
      action: () => {
        setFast(true);
        playback.play();
      },
    },
  ];

  return (
    <section className="contents" aria-labelledby="demo-title">
      <div className="mx-auto w-full max-w-[480px]">
        <div className="mb-3 flex min-h-10 items-center justify-between">
          <h2 id="demo-title" className="font-display text-lg font-semibold tracking-tight">
            Sample game
          </h2>

          {playback.finished ? (
            <button
              type="button"
              aria-label="Watch again"
              title="Watch again"
              className={`${ICON_BUTTON} ${ICON_BUTTON_IDLE}`}
              onClick={playback.replay}
            >
              <RestartIcon />
            </button>
          ) : (
            <div
              role="group"
              aria-label="Playback"
              className="flex gap-1 rounded-full bg-surface p-1"
            >
              {controls.map(({ label, active, path, action }) => (
                <button
                  key={label}
                  type="button"
                  aria-label={label}
                  aria-pressed={active}
                  title={label}
                  onClick={action}
                  className={`${ICON_BUTTON} ${active ? ICON_BUTTON_OPEN : "border-transparent text-ink-2 hover:bg-sunken hover:text-ink"}`}
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    className="size-5"
                  >
                    <path d={path} />
                  </svg>
                </button>
              ))}
            </div>
          )}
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
