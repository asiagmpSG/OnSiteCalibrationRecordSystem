import { Dec } from './decimal.js';
import { windowFromStart, selectWindow } from './window.js';
import { deviationsFromSetpoint, countOutsideTolerance } from './deviation.js';

/**
 * Choose the recording window automatically (user decision, 8 Dec 2026):
 * the most stable stretch of `durationSeconds` (3 or 4 h) out of all the data,
 * not the earliest stable one.
 *
 *  1. Every reading where a full window fits is a possible start.
 *  2. Stability of a window = its spread (highest minus lowest reading).
 *  3. Windows with every reading within ± tolerance of the set point are preferred;
 *     if no window passes, all windows are considered and the fail shows in the results.
 *  4. The window with the smallest spread is used; if several have the same spread,
 *     the earliest of them.
 *
 * No start when the recording is too short for one full window.
 *
 * @param {import('./types.js').Reading[]} readings
 * @param {{ setpoint: string|number, tolerance: string|number, durationSeconds: number, intervalSeconds: number }} options
 * @returns {{ start: string|null, spread: string|null, issues: import('./types.js').Issue[] }}
 */
export function findMostStableWindow(readings, { setpoint, tolerance, durationSeconds, intervalSeconds }) {
  const points = readings.filter((r) => r.timestamp && r.value !== null && r.value !== undefined);
  const candidates = [];
  for (const p of points) {
    const { window } = windowFromStart(readings, p.timestamp, durationSeconds, intervalSeconds);
    if (!window) continue;
    const inWindow = selectWindow(readings, window).filter((r) => r.value !== null && r.value !== undefined);
    const values = inWindow.map((r) => new Dec(r.value));
    const spread = Dec.max(...values).minus(Dec.min(...values));
    const passes = countOutsideTolerance(deviationsFromSetpoint(inWindow, setpoint), tolerance) === 0;
    candidates.push({ start: p.timestamp, spread, passes });
  }
  if (candidates.length === 0) {
    return {
      start: null,
      spread: null,
      issues: [{
        code: 'stable_start_not_found',
        severity: 'warning',
        message: `The recording is shorter than ${durationSeconds / 3600} hours, so no recording window can be set.`,
      }],
    };
  }

  const passing = candidates.filter((c) => c.passes);
  const pool = passing.length > 0 ? passing : candidates;
  // Smallest spread; on a tie the earlier window stays (strictly smaller replaces it).
  const chosen = pool.reduce((min, c) => (c.spread.lt(min.spread) ? c : min), pool[0]);
  return { start: chosen.start, spread: chosen.spread.toString(), issues: [] };
}
