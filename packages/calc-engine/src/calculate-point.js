import { roundTo } from './decimal.js';
import { selectWindow } from './window.js';
import { summarise, sourceResolution } from './statistics.js';
import { deviationsFromSetpoint, largestDeviation, countOutsideTolerance } from './deviation.js';
import { checkReadings } from './quality.js';
import { toSeconds } from './time.js';
import { ENGINE_VERSION } from './version.js';

/**
 * Results for one calibration point (one setpoint, one reference channel, one window).
 *
 * Steps: select the window -> check data quality -> min/max/mean of the numeric readings
 * -> deviation of each reading from the setpoint -> rounded values for the report.
 *
 * No correction is applied here. Corrections are added as a separate, named step
 * once the approved method for the reference certificate is confirmed.
 *
 * @param {import('./types.js').Reading[]} readings  All readings of the chosen channel.
 * @param {Object} options
 * @param {import('./types.js').TimeWindow} options.window
 * @param {string|number} options.setpoint
 * @param {string|number} [options.tolerance]  ± tolerance; when given, readings outside it are counted.
 * @param {number|'source'} options.decimals  Report decimals, or 'source' for the instrument's resolution.
 * @param {number} [options.expectedIntervalSeconds]
 * @param {number} [options.requiredDurationSeconds]
 */
export function calculatePoint(readings, options) {
  const { window, setpoint, tolerance, decimals, expectedIntervalSeconds, requiredDurationSeconds } = options;

  const inWindow = selectWindow(readings, window);
  const issues = checkReadings(inWindow, { expectedIntervalSeconds, requiredDurationSeconds });
  const numeric = inWindow.filter((r) => r.value !== null);

  const stats = summarise(numeric.map((r) => r.value));
  const deviations = deviationsFromSetpoint(inWindow, setpoint);
  const reportDecimals = decimals === 'source' ? sourceResolution(numeric.map((r) => r.rawText)) : decimals;

  const timed = inWindow.filter((r) => r.timestamp);
  const durationSeconds = timed.length >= 2
    ? toSeconds(timed[timed.length - 1].timestamp) - toSeconds(timed[0].timestamp)
    : 0;

  return {
    engineVersion: ENGINE_VERSION,
    setpoint: String(setpoint),
    window,
    durationSeconds,
    readingCount: inWindow.length,
    exact: {
      min: stats.min,
      max: stats.max,
      mean: stats.mean,
      largestDeviation: largestDeviation(deviations),
    },
    readingsOutsideTolerance: tolerance === undefined ? null : countOutsideTolerance(deviations, tolerance),
    reportDecimals,
    rounded: {
      min: roundTo(stats.min, reportDecimals),
      max: roundTo(stats.max, reportDecimals),
      mean: roundTo(stats.mean, reportDecimals),
    },
    rows: deviations.map((d) => ({
      ...d,
      roundedValue: roundTo(d.value, reportDecimals),
      roundedDeviation: roundTo(d.deviation, reportDecimals),
    })),
    issues,
  };
}
