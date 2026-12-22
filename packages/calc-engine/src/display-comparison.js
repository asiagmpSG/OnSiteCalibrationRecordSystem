import { Dec, isNumericString, normaliseNumber, decimalPlacesOf } from './decimal.js';

/**
 * Display-vs-reference comparison: at each time point the reference instrument and the
 * equipment's own display are read together (e.g. MSD water baths: 0, 5, 10 and 15 minutes).
 *
 * For each pair:
 *   deviation = the size of the difference between reference and display, with no sign
 *               (user confirmed 22 Dec 2026: "the deviation is neither positive or negative")
 *   within    = deviation ≤ tolerance entered for the set point
 * The set point passes only when every pair is within tolerance.
 *
 * Values stay exact (decimal.js). The deviation is shown to the larger number of decimals
 * of its two readings (50.0 vs 50.12 → "0.12"), so nothing is rounded away.
 *
 * @param {{ minute: number, reference: string, display: string }[]} pairs  readings as typed
 * @param {string|number} tolerance  e.g. "1" for ± 1
 * @returns {{
 *   rows: { minute: number, reference: string, display: string, deviation: string|null, within: boolean|null }[],
 *   complete: boolean, allWithin: boolean|null, outside: number, largestDeviation: string|null,
 *   issues: { severity: 'error'|'warning', message: string }[]
 * }}
 */
export function compareWithDisplay(pairs, tolerance) {
  const tol = new Dec(tolerance).abs();
  const issues = [];
  let largest = null;

  const rows = pairs.map((p) => {
    const reference = String(p.reference ?? '').trim();
    const display = String(p.display ?? '').trim();
    const ok = isNumericString(reference) && isNumericString(display);
    if (!ok) {
      if (reference !== '' || display !== '') {
        issues.push({ severity: 'error', message: `${p.minute} min: "${reference || '—'}" / "${display || '—'}" is not a number.` });
      }
      return { minute: p.minute, reference, display, deviation: null, within: null };
    }
    const ref = normaliseNumber(reference);
    const disp = normaliseNumber(display);
    const dev = new Dec(ref).minus(disp).abs();
    const places = Math.max(decimalPlacesOf(ref), decimalPlacesOf(disp));
    if (largest === null || dev.greaterThan(new Dec(largest))) largest = dev.toFixed(places);
    return { minute: p.minute, reference, display, deviation: dev.toFixed(places), within: dev.lessThanOrEqualTo(tol) };
  });

  const complete = rows.length > 0 && rows.every((r) => r.deviation !== null);
  if (!complete && issues.length === 0) issues.push({ severity: 'warning', message: 'Not all readings are entered yet.' });
  const outside = rows.filter((r) => r.within === false).length;
  return { rows, complete, allWithin: complete ? outside === 0 : null, outside, largestDeviation: largest, issues };
}
