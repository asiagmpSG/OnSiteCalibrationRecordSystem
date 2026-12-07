import { describe, it, expect } from 'vitest';
import {
  summarise,
  sourceResolution,
  roundTo,
  selectWindow,
  windowFromMarkers,
  deviationsFromSetpoint,
  largestDeviation,
  countOutsideTolerance,
  checkReadings,
  calculatePoint,
  addDays,
  formatDuration,
} from '../src/index.js';

const r = (sourceRow, time, value, marker = null) => ({
  sourceRow,
  timestamp: time ? `2026-12-03T${time}` : null,
  rawText: value ?? 'x',
  value,
  channel: 't(C)',
  marker,
});

describe('summarise', () => {
  it('computes exact min, max and mean', () => {
    expect(summarise(['49.86', '49.88', '49.85'])).toEqual({
      count: 3, min: '49.85', max: '49.88', mean: '49.86333333333333333333333333333333333333',
    });
  });
  it('returns nulls for no values', () => {
    expect(summarise([])).toEqual({ count: 0, min: null, max: null, mean: null });
  });
  it('avoids floating point error', () => {
    expect(summarise(['0.1', '0.2']).mean).toBe('0.15');
  });
});

describe('rounding', () => {
  it('rounds half away from zero like Excel ROUND', () => {
    expect(roundTo('49.865', 2)).toBe('49.87');
    expect(roundTo('-0.125', 2)).toBe('-0.13');
    expect(roundTo('303.15', 1)).toBe('303.2');
  });
  it('finds the resolution of source values', () => {
    expect(sourceResolution(['+49.86', '+105.1'])).toBe(2);
    expect(sourceResolution(['303.3', '29'])).toBe(1);
  });
});

describe('selectWindow', () => {
  const readings = [r(2, '11:27:13', '49.85'), r(3, '11:37:14', '49.86'), r(4, '11:47:14', '49.86'), r(5, '11:57:15', '49.87')];
  it('includes both ends', () => {
    const w = selectWindow(readings, { start: '2026-12-03T11:37:14', end: '2026-12-03T11:57:15' });
    expect(w.map((x) => x.sourceRow)).toEqual([3, 4, 5]);
  });
  it('rejects an end before the start', () => {
    expect(() => selectWindow(readings, { start: '2026-12-03T12:00:00', end: '2026-12-03T11:00:00' })).toThrow(RangeError);
  });
});

describe('windowFromMarkers', () => {
  it('uses one start and one end note', () => {
    const { window, issues } = windowFromMarkers([r(1, '11:00:00', '1', 'start'), r(2, '12:00:00', '1', 'end')]);
    expect(window).toEqual({ start: '2026-12-03T11:00:00', end: '2026-12-03T12:00:00' });
    expect(issues).toEqual([]);
  });
  it('returns no window and a warning when notes are ambiguous', () => {
    const { window, issues } = windowFromMarkers([r(1, '11:00:00', '1', 'start'), r(2, '11:10:00', '1', 'start'), r(3, '12:00:00', '1', 'end')]);
    expect(window).toBeNull();
    expect(issues[0].code).toBe('markers_ambiguous');
  });
  it('returns nothing when there are no notes', () => {
    expect(windowFromMarkers([r(1, '11:00:00', '1')])).toEqual({ window: null, issues: [] });
  });
});

describe('deviations', () => {
  it('is reference minus setpoint', () => {
    const rows = deviationsFromSetpoint([r(1, '11:00:00', '49.86'), r(2, '11:10:00', '50.20')], 50);
    expect(rows.map((x) => x.deviation)).toEqual(['-0.14', '0.2']);
    expect(largestDeviation(rows)).toBe('0.2');
  });
  it('counts readings outside ± tolerance; exactly on the limit is inside', () => {
    const rows = deviationsFromSetpoint([r(1, '11:00:00', '306.1'), r(2, '11:10:00', '306.0'), r(3, '11:20:00', '294.0'), r(4, '11:30:00', null)], 300);
    expect(countOutsideTolerance(rows, 6)).toBe(1);
    expect(countOutsideTolerance(rows, '6.1')).toBe(0);
  });
  it('keeps a null deviation for a non-numeric reading', () => {
    expect(deviationsFromSetpoint([r(1, '11:00:00', null)], 50)[0].deviation).toBeNull();
  });
});

describe('checkReadings', () => {
  it('flags gaps, duplicates, bad values and a short window', () => {
    const readings = [r(1, '11:00:00', '1'), r(2, '11:10:00', '1'), r(3, '11:10:00', '1'), r(4, '11:40:00', null)];
    const codes = checkReadings(readings, { expectedIntervalSeconds: 600, requiredDurationSeconds: 10800 }).map((i) => i.code);
    expect(codes).toContain('duplicate_timestamp');
    expect(codes).toContain('interval_gap');
    expect(codes).toContain('missing_value');
    expect(codes).toContain('window_too_short');
  });
  it('reports an empty window as an error', () => {
    expect(checkReadings([])[0]).toMatchObject({ code: 'no_readings', severity: 'error' });
  });
});

describe('calculatePoint', () => {
  it('produces exact and rounded results', () => {
    const readings = [r(1, '11:00:00', '49.86'), r(2, '11:10:00', '49.88'), r(3, '11:20:00', '49.85')];
    const res = calculatePoint(readings, {
      window: { start: '2026-12-03T11:00:00', end: '2026-12-03T11:20:00' },
      setpoint: 50,
      decimals: 'source',
    });
    expect(res.readingCount).toBe(3);
    expect(res.rounded).toEqual({ min: '49.85', max: '49.88', mean: '49.86' });
    expect(res.exact.largestDeviation).toBe('-0.15');
    expect(res.reportDecimals).toBe(2);
  });
});

describe('time helpers', () => {
  it('adds days across a month end', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
  it('formats durations', () => {
    expect(formatDuration(10807)).toBe('3:00:07');
  });
});
