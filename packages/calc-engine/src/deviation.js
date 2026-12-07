import { Dec } from './decimal.js';

/**
 * Deviation of each reading from the setpoint: reference minus setpoint.
 * This is the quantity shown in the data tables of the MSD reports.
 * Values are exact (unrounded) decimal strings.
 *
 * @param {import('./types.js').Reading[]} readings
 * @param {string|number} setpoint
 * @returns {{ timestamp: string|null, value: string|null, deviation: string|null, sourceRow: number }[]}
 */
export function deviationsFromSetpoint(readings, setpoint) {
  const sp = new Dec(setpoint);
  return readings.map((r) => ({
    sourceRow: r.sourceRow,
    timestamp: r.timestamp,
    value: r.value,
    deviation: r.value === null ? null : new Dec(r.value).minus(sp).toFixed(),
  }));
}

/**
 * Count of readings whose deviation from the setpoint is larger than ± tolerance.
 * A plain fact about the data; which acceptance rule applies is decided elsewhere.
 *
 * @param {{ deviation: string|null }[]} rows
 * @param {string|number} tolerance
 * @returns {number}
 */
export function countOutsideTolerance(rows, tolerance) {
  const tol = new Dec(tolerance).abs();
  return rows.filter((row) => row.deviation !== null && new Dec(row.deviation).abs().greaterThan(tol)).length;
}

/**
 * Largest absolute deviation, with its sign kept.
 * Information for the reviewer; the pass/fail rule is applied separately
 * once the approved acceptance basis is confirmed.
 *
 * @param {{ deviation: string|null }[]} rows
 * @returns {string|null}
 */
export function largestDeviation(rows) {
  let largest = null;
  for (const row of rows) {
    if (row.deviation === null) continue;
    const d = new Dec(row.deviation);
    if (largest === null || d.abs().greaterThan(largest.abs())) largest = d;
  }
  return largest === null ? null : largest.toFixed();
}
