/**
 * The nets minimax can judge positions with, as the engine package ships
 * them. The engine has one built in, which needs no download; any other is a
 * file the package ships, fetched when an engine is created with it. MCTS
 * reads no net.
 *
 * To offer another net, add it here, strongest first: its name, the SHA-256
 * of its file, which the engine reports once it has loaded it, the file's URL
 * from a `?url` import of the package, and a line on how strong it is.
 */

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

export const ENGINE_NETS: readonly [EngineNet, ...EngineNet[]] = [
  {
    name: "run2/g000",
    sha256: "167376a49b9fd585f6bc5211b118aefac0a321eb6f7f7663af7d73a14d5a91f6",
    url: null,
    strength: "The strongest net, built into the engine.",
  },
];

/** The strongest net, which minimax plays and analyzes with until another is chosen. */
export const DEFAULT_NET: string = ENGINE_NETS[0].name;

export function isEngineNet(value: unknown): value is string {
  return ENGINE_NETS.some((net) => net.name === value);
}

/** The net called `name`, or the strongest for a name not offered, or none given. */
export function engineNet(name: string | undefined): EngineNet {
  return ENGINE_NETS.find((net) => net.name === name) ?? ENGINE_NETS[0];
}
