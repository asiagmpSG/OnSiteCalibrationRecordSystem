import { Dec } from './decimal.js';
import { windowFromStart, selectWindow } from './window.js';
import { deviationsFromSetpoint, countOutsideTolerance } from './deviation.js';

/**
 * Choose the recording window automatically (user decision, 8 Dec 2026):
 * the most stable stretch of `durationSeconds` (3 or 4 h) out of all the data.
 *
 *  1. Every reading where a full window fits is a possible start.
 *  2. Stability of a window = its spread (highest minus lowest reading).
 *  3. Windows with every reading within ± tolerance of the set point are preferred;
 *     if no window passes, all windows are considered and the fail shows in the results.
 *  4. Among those, find the most stable window (smallest spread), then take the EARLIEST
 *     window that is about as stable: spread no more than that smallest spread plus a margin
 *     of 2 × the best window's normal wobble (its spread without its one most extreme reading),
 *     and at least 2 × the instrument resolution. So normal wobble does not push the start
 *     later than an engineer would put it, and a single spike does not widen the margin.
 *
 * Resolution = the smallest non-zero step between two readings in the file.
 * No start when the recording is too short for one full window.
 *
 * Checked against an engineer's choices on test recordings, e.g. a slow overshoot
 * (56.1 → 50.4) starts at the first 50.43 and a clean warm-up at the first 49.91.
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
    candidates.push({ start: p.timestamp, spread, trimmed: trimmedSpread(values), passes });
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
  const bestWindow = pool.reduce((min, c) => (c.spread.lt(min.spread) ? c : min), pool[0]);
  const best = bestWindow.spread;
  const resolution = smallestStep(points);
  // Margin from the best window's normal wobble; one odd reading (a spike) is left out of it,
  // so a spike does not make a warm-up reading look "about as stable".
  const allowance = Dec.max(bestWindow.trimmed.times(2), resolution.times(2));
  const chosen = pool.find((c) => c.spread.lte(best.plus(allowance)));
  return { start: chosen.start, spread: chosen.spread.toString(), issues: [] };
}

/** Spread of the values without the single value farthest from their median. */
function trimmedSpread(values) {
  if (values.length < 3) return Dec.max(...values).minus(Dec.min(...values));
  const sorted = [...values].sort((a, b) => a.comparedTo(b));
  const median = sorted[Math.floor(sorted.length / 2)];
  const low = median.minus(sorted[0]);
  const high = sorted[sorted.length - 1].minus(median);
  const kept = high.gte(low) ? sorted.slice(0, -1) : sorted.slice(1);
  return kept[kept.length - 1].minus(kept[0]);
}

function smallestStep(points) {
  let min = null;
  for (let i = 1; i < points.length; i += 1) {
    const step = new Dec(points[i].value).minus(points[i - 1].value).abs();
    if (!step.isZero() && (min === null || step.lt(min))) min = step;
  }
  return min ?? new Dec(0);
}
