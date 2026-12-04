import type { GameSnapshot } from "@poe2/protocol";
import { cellCount } from "@poe2/rules";

import { ClockGraph } from "./clock-graph.tsx";
import { liveClockTrace } from "./clock-graph-model.ts";
import { useClockReading } from "./use-game-clock.ts";

/** The game page's graph. Ticks only while mounted, so only while it is shown. */
export function LiveClockGraph({
  game,
  receivedAtMs,
}: {
  readonly game: GameSnapshot;
  readonly receivedAtMs: number | null;
}) {
  // Key the ticking reader so interpolation never crosses game boundaries.
  return <LiveClockGraphForGame key={game.id} game={game} receivedAtMs={receivedAtMs} />;
}

function LiveClockGraphForGame({
  game,
  receivedAtMs,
}: {
  readonly game: GameSnapshot;
  readonly receivedAtMs: number | null;
}) {
  const reading = useClockReading(game, receivedAtMs);
  const trace = liveClockTrace(game, reading);
  return trace === null ? null : (
    <ClockGraph trace={trace} axisEndPly={cellCount(game.variant.boardSize)} />
  );
}
