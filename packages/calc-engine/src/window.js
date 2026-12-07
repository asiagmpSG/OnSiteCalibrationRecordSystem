import { toSeconds } from './time.js';

/**
 * Readings whose timestamp falls inside the window, both ends inclusive.
 * Readings without a timestamp are never included.
 *
 * @param {import('./types.js').Reading[]} readings
 * @param {import('./types.js').TimeWindow} window
 */
export function selectWindow(readings, window) {
  const start = toSeconds(window.start);
  const end = toSeconds(window.end);
  if (end < start) {
    throw new RangeError(`Window end ${window.end} is before start ${window.start}`);
  }
  return readings.filter((r) => {
    if (!r.timestamp) return false;
    const t = toSeconds(r.timestamp);
    return t >= start && t <= end;
  });
}

/**
 * Window from a chosen start reading and the recording duration (e.g. 3 or 4 hours).
 *
 * The end is the reading closest to start + duration. Instruments drift a few seconds
 * per reading, so the last reading is rarely exactly on the hour. In job DOK55 this gives
 * exactly the windows the engineer used (11:37:14 → 14:37:21, 18:00:29 → 21:01:53,
 * 11:39:12 → 14:39:12).
 *
 * If the recording stops more than half an interval before start + duration, there is
 * not enough data: no window is returned and an error says so.
 *
 * @param {import('./types.js').Reading[]} readings
 * @param {string} start  Timestamp of the reading chosen as the start.
 * @param {number} durationSeconds
 * @param {number} intervalSeconds  Recording interval (for the "close enough" margin).
 * @returns {{ window: import('./types.js').TimeWindow|null, issues: import('./types.js').Issue[] }}
 */
export function windowFromStart(readings, start, durationSeconds, intervalSeconds) {
  const timed = readings.filter((r) => r.timestamp);
  if (!timed.some((r) => r.timestamp === start)) {
    return { window: null, issues: [{ code: 'start_not_a_reading', severity: 'error', message: `There is no reading at ${start}. Choose the start from the readings.` }] };
  }
  const startS = toSeconds(start);
  const target = startS + durationSeconds;
  let best = null;
  for (const r of timed) {
    const t = toSeconds(r.timestamp);
    if (t < startS) continue;
    if (best === null || Math.abs(t - target) < Math.abs(toSeconds(best.timestamp) - target)) best = r;
  }
  if (toSeconds(best.timestamp) < target - intervalSeconds / 2) {
    return {
      window: null,
      issues: [{
        code: 'recording_too_short',
        severity: 'error',
        message: `The recording ends at ${best.timestamp.replace('T', ' ')}, before ${durationSeconds / 3600} hours from the chosen start. Choose an earlier start.`,
      }],
    };
  }
  return { window: { start, end: best.timestamp }, issues: [] };
}

/**
 * Suggest a window from "(start)" / "(end)" notes the engineer wrote in the file.
 * Only a suggestion: the engineer confirms the window in the application.
 *
 * @param {import('./types.js').Reading[]} readings
 * @returns {{ window: import('./types.js').TimeWindow|null, issues: import('./types.js').Issue[] }}
 */
export function windowFromMarkers(readings) {
  const starts = readings.filter((r) => r.marker === 'start');
  const ends = readings.filter((r) => r.marker === 'end');
  const issues = [];

  if (starts.length === 0 && ends.length === 0) {
    return { window: null, issues };
  }
  if (starts.length !== 1 || ends.length !== 1) {
    issues.push({
      code: 'markers_ambiguous',
      severity: 'warning',
      message: `Found ${starts.length} start and ${ends.length} end notes in the file; expected one of each. Choose the window manually.`,
    });
    return { window: null, issues };
  }
  const window = { start: starts[0].timestamp, end: ends[0].timestamp };
  if (!window.start || !window.end || toSeconds(window.end) < toSeconds(window.start)) {
    issues.push({
      code: 'markers_invalid',
      severity: 'warning',
      message: 'The start/end notes in the file do not form a valid window. Choose the window manually.',
    });
    return { window: null, issues };
  }
  return { window, issues };
}
