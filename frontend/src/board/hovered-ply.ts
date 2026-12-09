import { createContext } from "react";

/**
 * The ply a pointer rests on over a strip under the board, or `null`. A
 * scrubber provides it, so the strip can draw that ply's point larger.
 */
export const HoveredPlyContext = createContext<number | null>(null);
