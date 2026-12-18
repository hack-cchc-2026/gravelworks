/**
 * Dimensions of a condition are typed in metres or in feet and inches, and
 * always stored in inches. Pure conversions and text parsing.
 */
export type LengthUnit = 'm' | 'ft';

export const METERS_PER_INCH = 0.0254;
const INCHES_PER_FOOT = 12;
/** Decimals shown when a stored value is written back in the form. */
const DISPLAY_DECIMALS = 3;
/** Decimals of the inches computed from a value typed in metres. */
const SENT_DECIMALS = 6;

/**
 * Rounded to a millionth of an inch, far below anything a plan can measure:
 * 0.3048 m is exactly 12 in, not 12.000000000000002.
 */
export function metersToInches(meters: number): number {
  return roundTo(meters / METERS_PER_INCH, SENT_DECIMALS);
}

export function inchesToMeters(inches: number): number {
  return inches * METERS_PER_INCH;
}

export function feetInchesToInches(feet: number, inches: number): number {
  return feet * INCHES_PER_FOOT + inches;
}

function roundTo(value: number, decimals: number): number {
  return Number(value.toFixed(decimals));
}

/** Whole feet plus the remaining inches, rounded for display; 23.9996 in is 2 ft 0 in, never 1 ft 12 in. */
export function inchesToFeetInches(total: number): { feet: number; inches: number } {
  let feet = Math.floor(total / INCHES_PER_FOOT);
  let inches = roundTo(total - feet * INCHES_PER_FOOT, DISPLAY_DECIMALS);
  if (inches >= INCHES_PER_FOOT) {
    feet += 1;
    inches = 0;
  }
  return { feet, inches };
}

const DECIMAL = /^-?(\d+([.,]\d*)?|[.,]\d+)$/;

/** Reads "2,5" or "2.5". Empty text is `null`; anything that is not a number is `NaN`. */
export function parseDecimal(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  if (!DECIMAL.test(trimmed)) return Number.NaN;
  return Number(trimmed.replace(',', '.'));
}

/** "2,4": comma as decimal mark, no thousands separator, no trailing zeros. */
export function formatDecimal(value: number, maxDecimals = DISPLAY_DECIMALS): string {
  return String(roundTo(value, maxDecimals)).replace('.', ',');
}
