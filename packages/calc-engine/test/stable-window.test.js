import { describe, it, expect } from 'vitest';
import { findMostStableWindow } from '../src/index.js';

/** Readings every 10 minutes from 09:00 on 8 Dec 2026. */
function series(values) {
  return values.map((value, i) => {
    const m = 540 + i * 10;
    const hh = String(Math.floor(m / 60) % 24).padStart(2, '0');
    const mm = String(m % 60).padStart(2, '0');
    const isNumber = /^[+-]?\d/.test(value);
    return { timestamp: `2026-12-08T${hh}:${mm}:00`, value: isNumber ? value : null, rawText: value, channel: 'c', sourceRow: i + 1 };
  });
}
const at = (n) => series(Array(n + 1).fill('0'))[n - 1].timestamp; // time of the n-th reading
const opts = (setpoint, tolerance) => ({ setpoint, tolerance, durationSeconds: 3 * 3600, intervalSeconds: 600 });

// Values from the test recordings "261208 A.. .txt" (fake data, see EXPECTED.md).
// Expected = the most stable 3 h (smallest spread), all readings within tolerance where possible.
describe('findMostStableWindow', () => {
  it('A01 clean warm-up: the most stable 3 h start at the 5th reading (49.99)', () => {
    expect(findMostStableWindow(series(["38.20", "46.10", "49.62", "49.91", "49.99", "49.98", "50.01", "49.97", "50.00", "49.99", "49.97", "50.00", "49.97", "50.00", "49.97", "49.98", "50.00", "50.02", "49.98", "49.98", "50.01", "50.03", "50.00", "49.99", "50.03", "49.97"]), opts(50, 2)).start).toBe(at(5));
  });

  it('A03 slow overshoot: the most stable 3 h start at the 11th reading (50.39), not while still coming down', () => {
    expect(findMostStableWindow(series(["41.00", "56.10", "53.60", "52.30", "51.55", "51.05", "50.72", "50.52", "50.43", "50.40", "50.39", "50.37", "50.37", "50.36", "50.37", "50.39", "50.37", "50.38", "50.39", "50.37", "50.38", "50.36", "50.36", "50.37", "50.39", "50.38", "50.37", "50.38", "50.38", "50.37"]), opts(50, 2)).start).toBe(at(11));
  });

  it('A05 door opened: uses the stable part after the door, not the recovery reading', () => {
    expect(findMostStableWindow(series(["105.15", "105.15", "105.17", "105.18", "105.15", "105.16", "105.12", "105.16", "105.16", "105.18", "105.17", "105.14", "98.40", "103.80", "104.95", "105.13", "105.15", "105.11", "105.14", "105.12", "105.12", "105.11", "105.16", "105.12", "105.12", "105.13", "105.16", "105.11", "105.14", "105.14", "105.16", "105.16", "105.16", "105.13", "105.13", "105.13"]), opts(105, 2)).start).toBe(at(16));
  });

  it('A09 prefers a window with every reading within tolerance', () => {
    expect(findMostStableWindow(series(["44.00", "52.10", "52.05", "51.85", "51.80", "51.80", "51.76", "51.76", "51.78", "51.78", "51.83", "51.77", "51.75", "51.85", "51.80", "51.76", "51.80", "51.75", "51.80", "51.85", "51.84", "51.82", "51.78", "51.79"]), opts(50, 2)).start).toBe(at(4));
  });

  it('A10 unavoidable spike: keeps the most stable window (the fail shows), not the warm-up', () => {
    expect(findMostStableWindow(series(["45.00", "49.80", "49.98", "50.02", "50.00", "50.02", "49.99", "49.98", "50.02", "50.03", "50.02", "52.60", "50.02", "50.02", "50.01", "49.98", "50.00", "49.99", "49.97", "49.97"]), opts(50, 2)).start).toBe(at(2));
  });

  it('A13 cooling down: starts at the last settling reading (105.12)', () => {
    expect(findMostStableWindow(series(["141.00", "121.50", "109.80", "106.20", "105.40", "105.12", "105.09", "105.10", "105.08", "105.07", "105.13", "105.11", "105.10", "105.13", "105.10", "105.12", "105.12", "105.08", "105.09", "105.09", "105.08", "105.11", "105.09", "105.10", "105.08", "105.12"]), opts(105, 2)).start).toBe(at(6));
  });

  it('A16 skips an unreadable reading (starts at the 4th reading, 49.99)', () => {
    expect(findMostStableWindow(series(["40.00", "48.90", "49.90", "49.99", "50.00", "50.03", "50.02", "49.98", "49.98", "50.00", "49.97", "----", "49.98", "49.97", "50.01", "50.02", "50.02", "49.98", "50.01", "50.01", "49.98", "50.02", "50.03", "49.98"]), opts(50, 2)).start).toBe(at(4));
  });

  it('A11 too short: no window', () => {
    const found = findMostStableWindow(series(["40.00", "48.90", "49.90", "49.99", "49.99", "50.01", "50.03", "50.00", "50.03", "50.03", "50.03", "49.99", "49.98", "49.98", "49.98", "49.98", "50.01"]), opts(50, 2));
    expect(found.start).toBe(null);
    expect(found.issues[0].code).toBe('stable_start_not_found');
  });
  it('A15 across midnight: the 4th reading (49.93), not the lower 3rd reading (49.85)', () => {
    expect(findMostStableWindow(series(["39.00", "47.50", "49.85", "49.93", "49.95", "49.93", "49.94", "49.97", "49.95", "49.95", "49.97", "49.97", "49.95", "49.96", "49.95", "49.95", "49.96", "49.95", "49.95", "49.95", "49.98", "49.96", "49.97", "49.98"]), opts(50, 2)).start).toBe(at(4));
  });
});
