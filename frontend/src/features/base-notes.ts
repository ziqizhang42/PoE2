/** What the base picker says about a base, and about text that is not one. */

import {
  BASE_CONSTANTS,
  BASE_DECIMALS,
  baseInfo,
  baseValue,
  lineValue,
  MAX_BASE,
  MIN_BASE,
  STANDARD_BASE,
  type BaseConstant,
  type BaseId,
} from "@poe2/rules";

import { formatPoints } from "../board/half-points.ts";

/**
 * The bases offered as chips. The silver ratio and the plastic number are
 * left out, for whoever types their names to find.
 */
export const BASE_CHOICES: readonly BaseId[] = [STANDARD_BASE, "sqrt2", "phi", "e", "pi"];

const CONSTANT_NOTES: Readonly<Record<BaseConstant, string>> = {
  sqrt2: "The square root of 2: two more pieces double a line.",
  plastic:
    "You found the plastic number. ρ³ = ρ + 1, so a line is worth the lines two and three shorter put together.",
  phi: "The golden ratio. φ² = φ + 1, so a line is worth the two lines just shorter put together.",
  silver:
    "You found the silver ratio, 1 + √2. A line is worth twice the line one shorter, plus the line two shorter.",
  e: "Euler's number: lines grow as naturally as anything can.",
  pi: "Lines grow by π. The board stays square.",
};

const WHOLE_NOTES: Readonly<Record<string, string>> = {
  "1": "Every line is worth 1, however long, so pieces score more apart than in a line.",
  "2": "The standard game: each further piece doubles a line.",
  "3": "Each further piece triples a line.",
  "4": "Each further piece quadruples a line. The longest line usually decides it.",
};

/** A line about playing under `base`, and how it compares with the standard game. */
export function baseNote(base: BaseId): string {
  if (Object.hasOwn(CONSTANT_NOTES, base)) {
    return CONSTANT_NOTES[base as BaseConstant];
  }
  const whole = WHOLE_NOTES[base];
  if (whole !== undefined) {
    return whole;
  }
  const five = formatPoints(lineValue(5, base));
  return baseValue(base) < 2
    ? `Lines grow more slowly than in the standard game: five in a row pay ${five}, not 16.`
    : `Lines grow faster than in the standard game: five in a row pay ${five}, not 16.`;
}

/** How near a typed decimal must come to a constant to be asked about it. */
const NEARBY = 0.01;

/** The constant a typed decimal is nearly, such as φ for 1.62, or `null`. */
export function nearbyConstant(base: BaseId): BaseConstant | null {
  if (baseInfo(base).name !== null) {
    return null;
  }
  const value = baseValue(base);
  return BASE_CONSTANTS.find((constant) => Math.abs(baseValue(constant) - value) < NEARBY) ?? null;
}

const RANGE = `a decimal from ${String(MIN_BASE)} to ${String(MAX_BASE)}, such as 1.7, or a constant, such as e or golden ratio`;

/** Why typed text is not a base, with a nudge towards one that is. */
export function unreadableNote(text: string): string {
  const typed = text.trim().toLowerCase();
  if (typed === "tau" || typed === "τ") {
    return "τ is 6.28…, past 4. Half of it is π, which is in.";
  }
  if (typed === "i" || typed === "√-1" || typed === "sqrt(-1)") {
    return "Imaginary lines aren't scored here.";
  }
  if (typed === "∞" || typed === "inf" || typed === "infinity") {
    return "The longest line would win everything. Try 4.";
  }
  if (typed === "0") {
    return "Every line would be worth nothing. Try 1.";
  }
  const number = /^-?\d*\.?\d+$/u.test(typed) ? Number(typed) : null;
  if (number !== null && number < 0) {
    return "A negative base would turn every other line into a penalty. Try 1 to 4.";
  }
  if (number !== null && number < MIN_BASE) {
    return "Under 1, longer lines would be worth less than shorter ones. Try 1 to 4.";
  }
  if (number !== null && number > MAX_BASE) {
    return "Lines would grow too fast to count. Try 1 to 4.";
  }
  if (number !== null) {
    return `${String(BASE_DECIMALS)} decimal places at most, or a constant by name, such as e.`;
  }
  return `A base is ${RANGE}.`;
}
