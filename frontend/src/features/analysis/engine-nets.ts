/**
 * The nets each search can judge positions with: those the engine package
 * ships, from its manifests, `nets` for minimax and `mctsNets` for MCTS (since
 * 0.17.0), strongest first, and last, the weakest, no net at all. Each search
 * has one net built in, which needs no download; any other is a file of the
 * package, fetched when an engine is created with it.
 *
 * A net a manifest lists is offered once its file is named below, so the
 * bundler includes it: a release that adds one fails the tests until it is.
 */

import {
  mctsNets,
  nets,
  supportedEvaluators,
  supportedMctsEvaluators,
  type Evaluator,
  type MctsEvaluator,
  type PackagedNet,
  type Search,
} from "@poe2/engine-wasm";
import mcts2G000Url from "@poe2/engine-wasm/nets/mcts2-g000.poe2net?url";
import mcts4G000Url from "@poe2/engine-wasm/nets/mcts4-g000.poe2net?url";
import mcts5G000Url from "@poe2/engine-wasm/nets/mcts5-g000.poe2net?url";
import mcts5G002Url from "@poe2/engine-wasm/nets/mcts5-g002.poe2net?url";
import mcts5G001Url from "@poe2/engine-wasm/nets/mcts5-g001.poe2net?url";
import run1G000Url from "@poe2/engine-wasm/nets/run1-g000.poe2net?url";
import run1G001Url from "@poe2/engine-wasm/nets/run1-g001.poe2net?url";
import run1G002Url from "@poe2/engine-wasm/nets/run1-g002.poe2net?url";

export interface EngineNet {
  /** `<run>/<generation>`, as the engine names it, or `NO_NET`; saved by it. */
  readonly name: string;
  /** What a choice of it shows: the name, or "No net". */
  readonly label: string;
  /**
   * How the search judges a position, as `engine.info.evaluator` reports it:
   * minimax with a net `"pattern-gain"`, without `"two-ply-closure"`, and
   * MCTS with a net `"policy-value"`, without `"random-playouts"`.
   */
  readonly evaluator: Evaluator | MctsEvaluator;
  /**
   * The SHA-256 of the net's file, as `engine.info.net.sha256` reports it;
   * null for no net.
   */
  readonly sha256: string | null;
  /** Where the net's file is fetched from; null for a net built into the engine, and for no net. */
  readonly url: string | null;
  /** How strong it is, said where a net is chosen in the engine settings. */
  readonly strength: string;
  /**
   * The score, in percent, of the gate it won against the net below it, or
   * null for a net that won none and for no net.
   */
  readonly gateScorePercent: number | null;
}

/** The nets offered for one search, strongest first; there is always one. */
export type SearchNets = readonly [EngineNet, ...EngineNet[]];

/**
 * Where the browser fetches each net's file, by the manifest's `file`. The
 * built-in nets' are left out: an engine given no net has its search's.
 */
const NET_FILES: Readonly<Record<string, string>> = {
  "./nets/run1-g002.poe2net": run1G002Url,
  "./nets/run1-g001.poe2net": run1G001Url,
  "./nets/run1-g000.poe2net": run1G000Url,
  "./nets/mcts5-g002.poe2net": mcts5G002Url,
  "./nets/mcts5-g001.poe2net": mcts5G001Url,
  "./nets/mcts5-g000.poe2net": mcts5G000Url,
  "./nets/mcts4-g000.poe2net": mcts4G000Url,
  "./nets/mcts2-g000.poe2net": mcts2G000Url,
};

/** What a gate was won against, when it was no net: the engine before nets, or random playouts. */
const NETLESS: Readonly<Record<string, string>> = {
  "v0.1": "the netless v0.1 engine",
  playouts: "random playouts",
};

/**
 * The gate the net won, against the net below it or, for a search's first
 * net, that search without one. Scores from different opening books cannot
 * be compared, so each names its own.
 */
function gateLine(manifest: readonly PackagedNet[], { gate }: PackagedNet): string | null {
  if (gate === null) {
    return null;
  }
  const against = manifest.some((net) => net.name === gate.against)
    ? gate.against
    : (NETLESS[gate.against] ?? `the ${gate.against} engine`);
  return `Scored ${String(gate.scorePercent)}% vs ${against} over ${String(gate.games)} ${gate.book} games.`;
}

function strengthOf(
  manifest: readonly PackagedNet[],
  net: PackagedNet,
  strongest: boolean,
): string {
  const standing =
    strongest && net.builtIn
      ? "Strongest, built in."
      : strongest
        ? "Strongest."
        : net.builtIn
          ? "Built in."
          : null;
  return [standing, gateLine(manifest, net)].filter((line) => line !== null).join(" ");
}

/** The choice of no net, saved by this name for either search. */
export const NO_NET = "none";

const NO_NET_CHOICES: Readonly<Record<Search, EngineNet>> = {
  // As the engine before nets (v0.1) judged, though its search has changed since.
  minimax: {
    name: NO_NET,
    label: "No net",
    evaluator: "two-ply-closure",
    sha256: null,
    url: null,
    strength: "Scores two placements past each line by the board alone, as before nets. Weakest.",
    gateScorePercent: null,
  },
  // MCTS as it was through the engine's 0.16.0.
  mcts: {
    name: NO_NET,
    label: "No net",
    evaluator: "random-playouts",
    sha256: null,
    url: null,
    strength: "Plays each line out with random moves, as before nets. Weakest.",
    gateScorePercent: null,
  },
};

/**
 * The nets of one manifest that can be offered, strongest first, and last no
 * net, when the engine has its evaluator.
 */
function offeredNets(
  manifest: readonly PackagedNet[],
  evaluator: Evaluator | MctsEvaluator,
  noNet: EngineNet,
  supported: readonly string[],
): SearchNets {
  const [first, ...rest] = [
    ...manifest.flatMap((net, index): EngineNet[] => {
      const url = net.builtIn ? null : (NET_FILES[net.file ?? ""] ?? null);
      if (!net.builtIn && url === null) {
        return [];
      }
      const strength = strengthOf(manifest, net, index === 0);
      const gateScorePercent = net.gate?.scorePercent ?? null;
      return [
        {
          name: net.name,
          label: net.name,
          evaluator,
          sha256: net.sha256,
          url,
          strength,
          gateScorePercent,
        },
      ];
    }),
    ...(supported.includes(noNet.evaluator) ? [noNet] : []),
  ];
  if (first === undefined) {
    throw new Error("The engine package offers no net for a search.");
  }
  return [first, ...rest];
}

/** Each search's nets, strongest first, then no net. */
export const SEARCH_NETS: Readonly<Record<Search, SearchNets>> = {
  minimax: offeredNets(nets, "pattern-gain", NO_NET_CHOICES.minimax, supportedEvaluators),
  mcts: offeredNets(mctsNets, "policy-value", NO_NET_CHOICES.mcts, supportedMctsEvaluators),
};

/** Minimax's nets. */
export const ENGINE_NETS: SearchNets = SEARCH_NETS.minimax;

/** Minimax's strongest net, which it plays and analyzes with until another is chosen. */
export const DEFAULT_NET: string = SEARCH_NETS.minimax[0].name;

/** MCTS's strongest net, which it plays and analyzes with until another is chosen. */
export const DEFAULT_MCTS_NET: string = SEARCH_NETS.mcts[0].name;

/** The handicaps an MCTS net learned from, in half-points, fewest to most. */
export interface LearnedHandicaps {
  readonly fewest: number;
  readonly most: number;
}

/**
 * The handicaps each MCTS net learned from, which the package does not say,
 * so they are written here, and a test fails when the package ships an MCTS
 * net they leave out. `mcts9/g000`, `mcts5`'s nets and `mcts4/g000` learned from games
 * whose handicaps were drawn from 4 to 10 points, so their expected results
 * follow the handicap from the first move. `mcts2/g000` learned at 5½ points,
 * the engine's 7×7 default through 0.17.0, and hardly moves in the opening,
 * so under any other its expected results are rough until late in the game.
 */
export const MCTS_NET_HANDICAPS: Readonly<Record<string, LearnedHandicaps>> = {
  "mcts9/g000": { fewest: 8, most: 20 },
  "mcts5/g002": { fewest: 8, most: 20 },
  "mcts5/g001": { fewest: 8, most: 20 },
  "mcts5/g000": { fewest: 8, most: 20 },
  "mcts4/g000": { fewest: 8, most: 20 },
  "mcts2/g000": { fewest: 11, most: 11 },
};

/** The strongest net of `search`, its default. */
export function defaultNet(search: Search): string {
  return SEARCH_NETS[search][0].name;
}

export function isEngineNet(value: unknown, search: Search = "minimax"): value is string {
  return SEARCH_NETS[search].some((net) => net.name === value);
}

/** The net of `search` called `name`, or its strongest for a name not offered, or none given. */
export function engineNet(name: string | undefined, search: Search = "minimax"): EngineNet {
  const offered = SEARCH_NETS[search];
  return offered.find((net) => net.name === name) ?? offered[0];
}
