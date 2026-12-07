import { describe, it, expect } from 'vitest';
import { findStableStart, moveStartToPass } from '../src/index.js';

/** Readings every 10 minutes from 10:00 on 1 Dec 2026. */
function series(values) {
  return values.map((value, i) => {
    const m = 600 + i * 10;
    const hh = String(Math.floor(m / 60)).padStart(2, '0');
    const mm = String(m % 60).padStart(2, '0');
    return { timestamp: `2026-12-01T${hh}:${mm}:00`, value, rawText: value, channel: 'c', sourceRow: i + 1 };
  });
}
const steady = (n, values) => Array.from({ length: n }, (_, i) => values[i % values.length]);
const opts = { durationSeconds: 3 * 3600, intervalSeconds: 600 };

describe('findStableStart', () => {
  it('starts after the warm-up jumps', () => {
    const r = series(['20.0', '150.0', '290.0', '302.4', ...steady(19, ['302.7', '302.9', '303.1'])]);
    expect(findStableStart(r, opts)).toEqual({ start: '2026-12-01T10:30:00', issues: [] });
  });

  it('starts at the first reading when the recording is already stable', () => {
    const r = series(steady(20, ['49.86', '49.87', '49.88']));
    expect(findStableStart(r, opts).start).toBe('2026-12-01T10:00:00');
  });

  it('does not treat a flat recording as jumpy', () => {
    const r = series([...steady(10, ['50.00']), '50.01', ...steady(10, ['50.00'])]);
    expect(findStableStart(r, opts).start).toBe('2026-12-01T10:00:00');
  });

  it('gives no start when the readings jump late and 3 hours do not fit after', () => {
    const r = series([...steady(15, ['50.0', '50.1']), '55.0', ...steady(6, ['55.0', '55.1'])]);
    const found = findStableStart(r, opts);
    expect(found.start).toBe(null);
    expect(found.issues[0].code).toBe('stable_start_not_found');
  });

  it('gives no start with too few readings', () => {
    expect(findStableStart(series(['50.0', '50.0']), opts).start).toBe(null);
  });

  it('skips readings that are not numbers', () => {
    const r = series(['20.0', '290.0', ...steady(20, ['300.1', '300.2'])]);
    r[5] = { ...r[5], value: null, rawText: '----' };
    expect(findStableStart(r, opts).start).toBe('2026-12-01T10:20:00');
  });
});

describe('moveStartToPass', () => {
  const pass = { setpoint: '50', tolerance: '2', ...opts };

  it('moves the start later when that avoids a reading outside tolerance', () => {
    // 52.05 at 10:20 is outside ± 2; starting at 10:30 leaves it out and 3 h still fit.
    const r = series(['40.0', '51.95', '52.05', ...steady(22, ['51.9', '51.8'])]);
    expect(findStableStart(r, opts).start).toBe('2026-12-01T10:10:00');
    expect(moveStartToPass(r, { ...pass, from: '2026-12-01T10:10:00' })).toEqual({ start: '2026-12-01T10:30:00', moved: true });
  });

  it('keeps the start when its window already passes', () => {
    const r = series(steady(20, ['49.9', '50.1']));
    expect(moveStartToPass(r, { ...pass, from: '2026-12-01T10:00:00' })).toEqual({ start: '2026-12-01T10:00:00', moved: false });
  });

  it('keeps the start when no later 3-hour window passes', () => {
    // The reading outside tolerance is near the end: every window that fits includes it.
    const r = series([...steady(18, ['50.0']), '52.5', '50.0', '50.0']);
    expect(moveStartToPass(r, { ...pass, from: '2026-12-01T10:00:00' })).toEqual({ start: '2026-12-01T10:00:00', moved: false });
  });
});

