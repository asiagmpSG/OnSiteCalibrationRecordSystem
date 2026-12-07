import { toSeconds, formatDuration } from './time.js';

/**
 * Data-quality checks on a set of readings (usually the readings inside the window).
 * Every finding is returned as an issue for the reviewer. Nothing is changed or removed.
 *
 * Limits such as the expected interval and required duration come from the
 * calibration profile, never from this code.
 *
 * @param {import('./types.js').Reading[]} readings
 * @param {Object} options
 * @param {number} [options.expectedIntervalSeconds]  e.g. 600 for 10 minutes.
 * @param {number} [options.intervalTolerance=0.5]    Fraction of the interval allowed before a gap is flagged.
 * @param {number} [options.requiredDurationSeconds] e.g. 10800 for 3 hours.
 * @returns {import('./types.js').Issue[]}
 */
export function checkReadings(readings, options = {}) {
  const { expectedIntervalSeconds, intervalTolerance = 0.5, requiredDurationSeconds } = options;
  const issues = [];

  if (readings.length === 0) {
    issues.push({ code: 'no_readings', severity: 'error', message: 'No readings in the selected window.' });
    return issues;
  }

  for (const r of readings) {
    if (!r.timestamp) {
      issues.push({ code: 'missing_timestamp', severity: 'error', message: `Row ${r.sourceRow} has no readable time.`, sourceRow: r.sourceRow });
    }
    if (r.value === null) {
      issues.push({ code: 'missing_value', severity: 'error', message: `Row ${r.sourceRow} value "${r.rawText}" is not a number.`, sourceRow: r.sourceRow });
    }
  }

  const timed = readings.filter((r) => r.timestamp);
  const seen = new Map();
  for (let i = 0; i < timed.length; i++) {
    const r = timed[i];
    if (seen.has(r.timestamp)) {
      issues.push({ code: 'duplicate_timestamp', severity: 'warning', message: `Rows ${seen.get(r.timestamp)} and ${r.sourceRow} have the same time ${r.timestamp}.`, sourceRow: r.sourceRow });
    } else {
      seen.set(r.timestamp, r.sourceRow);
    }
    if (i === 0) continue;
    const prev = timed[i - 1];
    const delta = toSeconds(r.timestamp) - toSeconds(prev.timestamp);
    if (delta <= 0 && r.timestamp !== prev.timestamp) {
      issues.push({ code: 'time_not_increasing', severity: 'error', message: `Row ${r.sourceRow} (${r.timestamp}) is not later than row ${prev.sourceRow} (${prev.timestamp}).`, sourceRow: r.sourceRow });
    } else if (expectedIntervalSeconds && delta > expectedIntervalSeconds * (1 + intervalTolerance)) {
      issues.push({ code: 'interval_gap', severity: 'warning', message: `Gap of ${formatDuration(delta)} between rows ${prev.sourceRow} and ${r.sourceRow}; expected about ${formatDuration(expectedIntervalSeconds)}.`, sourceRow: r.sourceRow });
    }
  }

  if (requiredDurationSeconds && timed.length >= 2) {
    const duration = toSeconds(timed[timed.length - 1].timestamp) - toSeconds(timed[0].timestamp);
    if (duration < requiredDurationSeconds) {
      issues.push({ code: 'window_too_short', severity: 'warning', message: `Window covers ${formatDuration(duration)}; the procedure requires ${formatDuration(requiredDurationSeconds)}.` });
    }
  }

  return issues;
}
