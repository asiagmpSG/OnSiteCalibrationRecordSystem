import Decimal from 'decimal.js';

/**
 * Decimal type used for every calibration value.
 *
 * - High precision so averages of many readings stay exact enough.
 * - ROUND_HALF_UP rounds .5 away from zero, the same as Excel's ROUND(),
 *   which is what the current Excel-based workflow uses.
 *   (To be confirmed against the approved procedure.)
 */
export const Dec = Decimal.clone({
  precision: 40,
  rounding: Decimal.ROUND_HALF_UP,
});

const NUMERIC = /^[+-]?\d+(\.\d+)?$/;

/** True when a string is a plain decimal number such as "+49.86" or "303.3". */
export function isNumericString(text) {
  return typeof text === 'string' && NUMERIC.test(text.trim());
}

/**
 * Normalise a numeric string to a canonical decimal string.
 * "+49.86" -> "49.86", "303.30" -> "303.30" (trailing zeros kept: they show resolution).
 */
export function normaliseNumber(text) {
  const trimmed = text.trim();
  return trimmed.startsWith('+') ? trimmed.slice(1) : trimmed;
}

/** Number of digits after the decimal point in a numeric string. */
export function decimalPlacesOf(text) {
  const dot = text.indexOf('.');
  return dot === -1 ? 0 : text.length - dot - 1;
}

/** Round a decimal string to a fixed number of decimal places, returning a string. */
export function roundTo(value, decimals) {
  if (value === null || value === undefined) return null;
  return new Dec(value).toFixed(decimals);
}
