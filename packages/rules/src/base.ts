/**
 * A game's base: what each further piece in a line multiplies the line's value
 * by. The standard game's is 2, so a line of X pieces is worth 2^(X-1). A
 * casual game may take another, written as its id: a decimal from 1 through 4
 * with at most two places, such as `"1.7"`, or one of a few named constants,
 * such as `"phi"` or `"e"`.
 *
 * Scores under most bases are not whole numbers, and doubles cannot tell two
 * of them apart when they come close, so who wins is decided exactly by
 * `signAtBase`: in whole numbers for a decimal, by the constant's own equation
 * for an algebraic one, and to 80 digits for e and π, which no score with whole
 * counts of lines can land on exactly.
 */

/** A base as games store and send it: `"2"`, `"1.7"`, `"phi"`. */
export type BaseId = string;

export const STANDARD_BASE: BaseId = "2";
export const MIN_BASE = 1;
export const MAX_BASE = 4;
/** Decimal places a written base may have. */
export const BASE_DECIMALS = 2;

/** The named constants, which are always written by name. */
export type BaseConstant = "sqrt2" | "plastic" | "phi" | "silver" | "e" | "pi";

export interface BaseInfo {
  readonly id: BaseId;
  /** How the base is written in play: "2", "1.7", "φ". */
  readonly symbol: string;
  /** A named constant's name, such as "the golden ratio"; `null` for a decimal. */
  readonly name: string | null;
  /** The base as near as a double comes. */
  readonly value: number;
}

type ExactBase =
  | { readonly kind: "rational"; readonly numerator: bigint; readonly denominator: bigint }
  | {
      readonly kind: "algebraic";
      /**
       * The constant's monic equation without its leading term, lowest power
       * first: x^d + m[d-1]·x^(d-1) + … + m[0] = 0.
       */
      readonly equation: readonly bigint[];
      readonly digits: bigint;
    }
  | { readonly kind: "transcendental"; readonly digits: bigint };

interface BaseDefinition extends BaseInfo {
  readonly exact: ExactBase;
}

/** Digits kept for an irrational base, far past where any reachable score could differ. */
const PRECISION = 80;
const SCALE = 10n ** BigInt(PRECISION);

function fixedPoint(decimal: string): bigint {
  const [whole = "0", fraction = ""] = decimal.split(".");
  return BigInt(whole + fraction.slice(0, PRECISION).padEnd(PRECISION, "0"));
}

const CONSTANTS: Readonly<Record<BaseConstant, BaseDefinition>> = {
  sqrt2: {
    id: "sqrt2",
    symbol: "√2",
    name: "the square root of 2",
    value: Math.SQRT2,
    // x² = 2
    exact: {
      kind: "algebraic",
      equation: [-2n, 0n],
      digits: fixedPoint(
        "1.41421356237309504880168872420969807856967187537694807317667973799073247846210703",
      ),
    },
  },
  plastic: {
    id: "plastic",
    symbol: "ρ",
    name: "the plastic number",
    value: 1.324_717_957_244_746,
    // x³ = x + 1
    exact: {
      kind: "algebraic",
      equation: [-1n, -1n, 0n],
      digits: fixedPoint(
        "1.32471795724474602596090885447809734073440405690173336453401505030282785124554759",
      ),
    },
  },
  phi: {
    id: "phi",
    symbol: "φ",
    name: "the golden ratio",
    value: (1 + Math.sqrt(5)) / 2,
    // x² = x + 1
    exact: {
      kind: "algebraic",
      equation: [-1n, -1n],
      digits: fixedPoint(
        "1.61803398874989484820458683436563811772030917980576286213544862270526046281890244",
      ),
    },
  },
  silver: {
    id: "silver",
    symbol: "1+√2",
    name: "the silver ratio",
    value: 1 + Math.SQRT2,
    // x² = 2x + 1
    exact: {
      kind: "algebraic",
      equation: [-1n, -2n],
      digits: fixedPoint(
        "2.41421356237309504880168872420969807856967187537694807317667973799073247846210703",
      ),
    },
  },
  e: {
    id: "e",
    symbol: "e",
    name: "Euler's number",
    value: Math.E,
    exact: {
      kind: "transcendental",
      digits: fixedPoint(
        "2.71828182845904523536028747135266249775724709369995957496696762772407663035354759",
      ),
    },
  },
  pi: {
    id: "pi",
    symbol: "π",
    name: "pi",
    value: Math.PI,
    exact: {
      kind: "transcendental",
      digits: fixedPoint(
        "3.14159265358979323846264338327950288419716939937510582097494459230781640628620899",
      ),
    },
  },
};

/** The named constants, smallest first. */
export const BASE_CONSTANTS: readonly BaseConstant[] = (
  Object.keys(CONSTANTS) as BaseConstant[]
).toSorted((left, right) => CONSTANTS[left].value - CONSTANTS[right].value);

/** A decimal in its one written form: no trailing zeros, no leading ones. */
const DECIMAL_ID = /^(?:[1-3](?:\.\d?[1-9])?|4)$/u;

const definitions = new Map<BaseId, BaseDefinition>();

function definitionOf(id: BaseId): BaseDefinition | null {
  const known = definitions.get(id);
  if (known !== undefined) {
    return known;
  }
  const definition = Object.hasOwn(CONSTANTS, id)
    ? CONSTANTS[id as BaseConstant]
    : DECIMAL_ID.test(id)
      ? decimalDefinition(id)
      : null;
  if (definition !== null) {
    definitions.set(id, definition);
  }
  return definition;
}

function decimalDefinition(id: BaseId): BaseDefinition {
  const [whole = "", fraction = ""] = id.split(".");
  return {
    id,
    symbol: id,
    name: null,
    value: Number(id),
    exact: {
      kind: "rational",
      numerator: BigInt(whole + fraction),
      denominator: 10n ** BigInt(fraction.length),
    },
  };
}

function requireDefinition(id: BaseId): BaseDefinition {
  const definition = definitionOf(id);
  if (definition === null) {
    throw new RangeError(`${JSON.stringify(id)} is not a base a game can have`);
  }
  return definition;
}

/** True for a base in its one written form: `"1.5"`, not `"1.50"`. */
export function isValidBase(id: string): boolean {
  return definitionOf(id) !== null;
}

export function isStandardBase(id: BaseId): boolean {
  return id === STANDARD_BASE;
}

/** What a base is called and worth; throws for an id no game can have. */
export function baseInfo(id: BaseId): BaseInfo {
  const { exact: _exact, ...info } = requireDefinition(id);
  return info;
}

export function baseValue(id: BaseId): number {
  return requireDefinition(id).value;
}

/** "φ", "e", "1.7". */
export function formatBase(id: BaseId): string {
  return requireDefinition(id).symbol;
}

/** Names and symbols a person might type for a constant. */
const CONSTANT_NAMES: ReadonlyMap<string, BaseConstant> = new Map([
  ["√2", "sqrt2"],
  ["sqrt2", "sqrt2"],
  ["sqrt(2)", "sqrt2"],
  ["root 2", "sqrt2"],
  ["ρ", "plastic"],
  ["rho", "plastic"],
  ["plastic", "plastic"],
  ["plastic number", "plastic"],
  ["φ", "phi"],
  ["ϕ", "phi"],
  ["phi", "phi"],
  ["golden", "phi"],
  ["golden ratio", "phi"],
  ["1+√2", "silver"],
  ["1+sqrt2", "silver"],
  ["1+sqrt(2)", "silver"],
  ["δ", "silver"],
  ["silver", "silver"],
  ["silver ratio", "silver"],
  ["e", "e"],
  ["euler", "e"],
  ["euler's number", "e"],
  ["π", "pi"],
  ["pi", "pi"],
]);

/**
 * The base a person typed, in its written form, or `null` when no game can
 * have it: a decimal from 1 through 4 with at most two places, or a constant
 * by name or symbol, such as "golden ratio" or "π".
 */
export function parseBase(text: string): BaseId | null {
  const typed = text.trim().toLowerCase().replaceAll(/\s+/gu, " ");
  const constant = CONSTANT_NAMES.get(typed) ?? CONSTANT_NAMES.get(typed.replaceAll(" ", ""));
  if (constant !== undefined) {
    return constant;
  }
  const match = /^0*(\d+)(?:\.(\d*))?$/u.exec(typed);
  if (match === null) {
    return null;
  }
  const whole = match[1] ?? "";
  const fraction = (match[2] ?? "").replace(/0+$/u, "");
  if (fraction.length > BASE_DECIMALS) {
    return null;
  }
  const id = fraction === "" ? whole : `${whole}.${fraction}`;
  return isValidBase(id) ? id : null;
}

/**
 * A line of `length` pieces under `base`: base^(length - 1). Multiplied out
 * rather than raised, so every engine gets the same double.
 */
export function lineValue(length: number, base: BaseId = STANDARD_BASE): number {
  if (base === STANDARD_BASE) {
    return 2 ** (length - 1);
  }
  const factor = requireDefinition(base).value;
  let value = 1;
  for (let piece = 1; piece < length; piece += 1) {
    value *= factor;
  }
  return value;
}

/**
 * The sign of Σ coefficients[k]·base^k, exactly. The coefficients must be
 * whole numbers; a score is one such sum, its counts of lines of each length.
 */
export function signAtBase(coefficients: readonly number[], base: BaseId): -1 | 0 | 1 {
  const exact = requireDefinition(base).exact;
  const terms = coefficients.map((coefficient) => {
    if (!Number.isSafeInteger(coefficient)) {
      throw new RangeError("coefficients must be whole numbers");
    }
    return BigInt(coefficient);
  });

  if (exact.kind === "rational") {
    // Scaled by denominator^(n-1), every term is whole.
    const last = terms.length - 1;
    let sum = 0n;
    for (const [power, term] of terms.entries()) {
      sum += term * exact.numerator ** BigInt(power) * exact.denominator ** BigInt(last - power);
    }
    return signOf(sum);
  }

  // An algebraic base cancels exactly only through its own equation; once
  // reduced below its degree, a sum that is not all zeros cannot vanish.
  // A transcendental one cancels only when every coefficient is zero.
  const reduced = exact.kind === "algebraic" ? reduce(terms, exact.equation) : terms;
  if (reduced.every((term) => term === 0n)) {
    return 0;
  }
  return signOf(evaluate(reduced, exact.digits));
}

/** `terms` with every power of the base at or above its degree rewritten below it. */
function reduce(terms: readonly bigint[], equation: readonly bigint[]): bigint[] {
  const degree = equation.length;
  const reduced = [...terms];
  for (let power = reduced.length - 1; power >= degree; power -= 1) {
    const lead = reduced[power] ?? 0n;
    if (lead === 0n) {
      continue;
    }
    // x^power = x^(power-degree) · x^degree = -x^(power-degree) · Σ equation[j]·x^j
    for (const [index, coefficient] of equation.entries()) {
      const at = power - degree + index;
      reduced[at] = (reduced[at] ?? 0n) - lead * coefficient;
    }
    reduced[power] = 0n;
  }
  return reduced;
}

/** Σ terms[k]·x^k in fixed point, x given to `PRECISION` places. */
function evaluate(terms: readonly bigint[], x: bigint): bigint {
  let total = 0n;
  for (let power = terms.length - 1; power >= 0; power -= 1) {
    total = (total * x) / SCALE + (terms[power] ?? 0n) * SCALE;
  }
  return total;
}

function signOf(value: bigint): -1 | 0 | 1 {
  return value > 0n ? 1 : value < 0n ? -1 : 0;
}
