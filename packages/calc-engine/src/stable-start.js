import { Dec } from './decimal.js';
import { windowFromStart } from './window.js';

/**
 * Find where the readings have stabilised, as an engineer would by eye:
 * the reading right after the last big jump (the end of the warm-up).
 *
 * "Big" is relative to the recording itself, not a fixed number of degrees:
 * a step between two readings is big when it is more than `jumpFactor` times the
 * normal reading-to-reading wobble. The wobble is the 90th percentile of the steps
 * in the second half of the recording (where the oven should be steady), and at least
 * the smallest step the instrument shows (its resolution), so a flat recording does
 * not make every small change look big.
 *
 * No big jump: the recording was already stable, so the first reading is the start.
 * If a full window (duration) does not fit after the stable point, for example because
 * the readings jump late in the recording, no start is returned: the engineer chooses.
 *
 * Only a suggestion: the engineer can always choose another start.
 *
 * Checked on job DOK55: 50 °C → 11:17:13 (after 48.41 → 49.77), 105 °C → 15:08:40
 * (after 103.55 → 105.30), 300 °C → 11:39:12 (after 299.1 → 302.4, same as the engineer).
 *
 * @param {import('./types.js').Reading[]} readings
 * @param {{ durationSeconds: number, intervalSeconds: number, jumpFactor?: number }} options
 * @returns {{ start: string|null, issues: import('./types.js').Issue[] }}
 */
export function findStableStart(readings, { durationSeconds, intervalSeconds, jumpFactor = 10 }) {
  const points = readings.filter((r) => r.timestamp && r.value !== null && r.value !== undefined);
  if (points.length < 3) {
    return { start: null, issues: [notFound('There are too few readings to find where they stabilise.')] };
  }

  const steps = points.slice(1).map((p, i) => new Dec(p.value).minus(points[i].value).abs());
  const smallest = steps.filter((s) => !s.isZero()).reduce((min, s) => (min === null || s.lt(min) ? s : min), null);
  const later = steps.slice(Math.floor(steps.length / 2)).sort((a, b) => a.comparedTo(b));
  let wobble = later[Math.max(0, Math.ceil(later.length * 0.9) - 1)];
  if (smallest && wobble.lt(smallest)) wobble = smallest;
  const threshold = wobble.times(jumpFactor);

  // steps[i] is the jump into points[i + 1].
  let startIndex = 0;
  steps.forEach((s, i) => { if (s.gt(threshold)) startIndex = i + 1; });
  const start = points[startIndex].timestamp;

  const fits = windowFromStart(readings, start, durationSeconds, intervalSeconds);
  if (!fits.window) {
    return {
      start: null,
      issues: [notFound(`The readings are steady from ${start.replace('T', ' ')}, but the recording has less than ${durationSeconds / 3600} hours after that. Choose the start yourself.`)],
    };
  }
  return { start, issues: [] };
}

function notFound(message) {
  return { code: 'stable_start_not_found', severity: 'warning', message };
}
