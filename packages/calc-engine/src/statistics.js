import { Dec, decimalPlacesOf } from './decimal.js';

/**
 * Count, minimum, maximum and mean of decimal strings, computed exactly.
 * Results are unrounded decimal strings; rounding happens only for display/report.
 *
 * @param {string[]} values  Decimal strings, e.g. ["49.86", "49.87"].
 * @returns {{ count: number, min: string|null, max: string|null, mean: string|null }}
 */
export function summarise(values) {
  if (values.length === 0) {
    return { count: 0, min: null, max: null, mean: null };
  }
  let min = new Dec(values[0]);
  let max = min;
  let sum = new Dec(0);
  for (const v of values) {
    const d = new Dec(v);
    if (d.lessThan(min)) min = d;
    if (d.greaterThan(max)) max = d;
    sum = sum.plus(d);
  }
  return {
    count: values.length,
    min: min.toFixed(),
    max: max.toFixed(),
    mean: sum.dividedBy(values.length).toFixed(),
  };
}

/**
 * Largest number of decimal places among the raw source values.
 * Used when a profile says "report at the resolution of the reference instrument".
 *
 * @param {string[]} rawValues  Values as they appeared in the source file.
 */
export function sourceResolution(rawValues) {
  return rawValues.reduce((dp, text) => Math.max(dp, decimalPlacesOf(text.trim())), 0);
}
