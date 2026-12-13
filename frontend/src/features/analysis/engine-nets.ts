/**
 * The nets minimax can judge positions with: those the engine package ships,
 * from its manifest, `nets`, strongest first. The engine has one built in,
 * which needs no download; any other is a file of the package, fetched when
 * an engine is created with it. MCTS reads no net.
 *
 * A net the manifest lists is offered once its file is named below, so the
 * bundler includes it: a release that adds one fails the tests until it is.
 */

import { nets, type PackagedNet } from "@poe2/engine-wasm";
import run1G000Url from "@poe2/engine-wasm/nets/run1-g000.poe2net?url";
import run1G001Url from "@poe2/engine-wasm/nets/run1-g001.poe2net?url";
import run1G002Url from "@poe2/engine-wasm/nets/run1-g002.poe2net?url";

export interface EngineNet {
  /** `<run>/<generation>`, as the engine names it. */
  readonly name: string;
  /** The SHA-256 of the net's file, as `engine.info.net.sha256` reports it. */
  readonly sha256: string;
  /** Where the net's file is fetched from; null for the net built into the engine. */
  readonly url: string | null;
  /** How strong it is, said where a net is chosen and nowhere else. */
  readonly strength: string;
}

/**
 * Where the browser fetches each net's file, by the manifest's `file`. The
 * built-in net's is left out: an engine given no net has it already.
 */
const NET_FILES: Readonly<Record<string, string>> = {
  "./nets/run1-g002.poe2net": run1G002Url,
  "./nets/run1-g001.poe2net": run1G001Url,
  "./nets/run1-g000.poe2net": run1G000Url,
};

/**
 * The gate the net won, against the net below it or, for the first net, the
 * engine before nets. Scores from different opening books cannot be compared,
 * so each names its own.
 */
function gateLine({ gate }: PackagedNet): string | null {
  if (gate === null) {
    return null;
  }
  const against = nets.some((net) => net.name === gate.against)
    ? gate.against
    : `the ${gate.against} engine, which had no net,`;
  return `Scored ${String(gate.scorePercent)}% against ${against} over ${String(gate.games)} games, from the ${gate.book} openings.`;
}

function strengthOf(net: PackagedNet, strongest: boolean): string {
  const standing =
    strongest && net.builtIn
      ? "The strongest net, built into the engine."
      : strongest
        ? "The strongest net."
        : net.builtIn
          ? "Built into the engine."
          : null;
  return [standing, gateLine(net)].filter((line) => line !== null).join(" ");
}

function offered(net: PackagedNet, index: number): EngineNet | null {
  const url = net.builtIn ? null : (NET_FILES[net.file ?? ""] ?? null);
  if (!net.builtIn && url === null) {
    return null;
  }
  return { name: net.name, sha256: net.sha256, url, strength: strengthOf(net, index === 0) };
}

function offeredNets(): readonly [EngineNet, ...EngineNet[]] {
  const [first, ...rest] = nets.flatMap((net, index) => offered(net, index) ?? []);
  if (first === undefined) {
    throw new Error("The engine package offers no net minimax can use.");
  }
  return [first, ...rest];
}

export const ENGINE_NETS: readonly [EngineNet, ...EngineNet[]] = offeredNets();

/** The strongest net, which minimax plays and analyzes with until another is chosen. */
export const DEFAULT_NET: string = ENGINE_NETS[0].name;

export function isEngineNet(value: unknown): value is string {
  return ENGINE_NETS.some((net) => net.name === value);
}

/** The net called `name`, or the strongest for a name not offered, or none given. */
export function engineNet(name: string | undefined): EngineNet {
  return ENGINE_NETS.find((net) => net.name === name) ?? ENGINE_NETS[0];
}
