import { Dec, isNumericString, normaliseNumber, decimalPlacesOf } from './decimal.js';

/**
 * One reading pair per set point: the equipment's own display (a) and the reference
 * thermocouple (b), read after the equipment has stabilised (e.g. MSD muffle furnaces at
 * 450, 800 and 1025 °C; report columns "LED Display (a)", "Thermocouple (b)", "Result (a – b)").
 *
 * For each set point (user decisions, 22 Dec 2026):
 *   difference = a − b, WITH its sign ("10" if positive, "-10" if negative)
 *   aWithin    = |a − set point| ≤ tolerance
 *   bWithin    = |b − set point| ≤ tolerance
 *   diffWithin = |a − b| ≤ tolerance
 *   pass       = all three are true
 * The tolerance is the one stored for the unit (± 25 for MSD furnaces, editable).
 *
 * Values stay exact (decimal.js). The difference is shown to the larger number of decimals
 * of its two readings (452 vs 448.6 → "3.4"). Text that is not a number is refused, never guessed.
 *
 * @param {{ setPoint: string|number, display: string, reference: string }[]} rows  readings as typed
 * @param {string|number} tolerance  e.g. "25" for ± 25
 */
export function compareDisplayAndReference(rows, tolerance) {
  const tol = new Dec(tolerance).abs();
  const issues = [];

  const results = rows.map((r) => {
    const setPoint = String(r.setPoint ?? '').trim();
    const display = String(r.display ?? '').trim();
    const reference = String(r.reference ?? '').trim();
    const empty = { setPoint, display, reference, difference: null, aWithin: null, bWithin: null, diffWithin: null, pass: null };
    if (!isNumericString(setPoint)) {
      issues.push({ severity: 'error', message: `Set point "${setPoint || '—'}" is not a number.` });
      return empty;
    }
    if (!isNumericString(display) || !isNumericString(reference)) {
      if (display !== '' || reference !== '') {
        const bad = [display, reference].filter((v) => v !== '' && !isNumericString(v));
        if (bad.length) issues.push({ severity: 'error', message: `${setPoint} °C: "${bad.join('", "')}" is not a number.` });
      }
      return empty;
    }
    const sp = new Dec(normaliseNumber(setPoint));
    const a = normaliseNumber(display);
    const b = normaliseNumber(reference);
    const diff = new Dec(a).minus(b);
    const places = Math.max(decimalPlacesOf(a), decimalPlacesOf(b));
    const aWithin = new Dec(a).minus(sp).abs().lessThanOrEqualTo(tol);
    const bWithin = new Dec(b).minus(sp).abs().lessThanOrEqualTo(tol);
    const diffWithin = diff.abs().lessThanOrEqualTo(tol);
    // toFixed of a negative zero would print "-0.0"; a difference of zero has no sign.
    const difference = diff.isZero() ? new Dec(0).toFixed(places) : diff.toFixed(places);
    return { setPoint, display, reference, difference, aWithin, bWithin, diffWithin, pass: aWithin && bWithin && diffWithin };
  });

  const complete = results.length > 0 && results.every((r) => r.pass !== null);
  if (!complete && !issues.some((i) => i.severity === 'error')) issues.push({ severity: 'warning', message: 'Not all readings are entered yet.' });
  const failed = results.filter((r) => r.pass === false).length;
  let largest = null;
  for (const r of results) {
    if (r.difference === null) continue;
    if (largest === null || new Dec(r.difference).abs().greaterThan(new Dec(largest.difference).abs())) largest = r;
  }
  return {
    rows: results,
    complete,
    allPass: complete ? failed === 0 : null,
    failed,
    largestDifference: largest ? { setPoint: largest.setPoint, difference: largest.difference } : null,
    issues,
  };
}
