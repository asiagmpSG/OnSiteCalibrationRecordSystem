import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { calculatePoint, windowFromMarkers, windowFromStart } from '@agmp/calc-engine';
import { parseAccuMacTxt } from '../src/modules/import/adapters/accumac-txt.js';
import { parseTesto440Csv } from '../src/modules/import/adapters/testo440-csv.js';
import { dateFromFilename } from '../src/modules/import/adapters/index.js';

/**
 * Regression test: Drying Oven DOK55, MSD, Report No. 1233984 (Dec 2026).
 * Expected values are copied from the issued report.
 * Raw files are the engineer's original exports.
 */

const fixture = (name) => readFileSync(fileURLToPath(new URL(`./fixtures/dok55/${name}`, import.meta.url)), 'latin1');
const fixtureUtf8 = (name) => readFileSync(fileURLToPath(new URL(`./fixtures/dok55/${name}`, import.meta.url)), 'utf8');

// Drying oven profile values used by the engineer (SOP: 3 h recording, 10 min interval).
const PROFILE = { expectedIntervalSeconds: 600, requiredDurationSeconds: 3 * 3600, decimals: 'source' };

describe('DOK55 set point 50 °C (AccuMac .txt)', () => {
  const parsed = parseAccuMacTxt(fixture('261203 50 deg.txt'), { recordingDate: dateFromFilename('261203 50 deg.txt') });

  it('reads all 23 readings with no errors', () => {
    expect(parsed.readings).toHaveLength(23);
    expect(parsed.issues.filter((i) => i.severity === 'error')).toEqual([]);
  });

  it('suggests the window from the engineer\'s (start)/(end) notes', () => {
    expect(windowFromMarkers(parsed.readings).window).toEqual({ start: '2026-12-03T11:37:14', end: '2026-12-03T14:37:21' });
  });

  it('matches the report: max 49.88, min 49.85, average 49.87 from 19 readings', () => {
    const { window } = windowFromMarkers(parsed.readings);
    const res = calculatePoint(parsed.readings, { ...PROFILE, window, setpoint: 50 });
    expect(res.readingCount).toBe(19);
    expect(res.rounded).toEqual({ max: '49.88', min: '49.85', mean: '49.87' });
    expect(res.rows[0]).toMatchObject({ timestamp: '2026-12-03T11:37:14', roundedValue: '49.86', roundedDeviation: '-0.14' });
    expect(res.issues).toEqual([]);
  });
});

describe('DOK55 set point 105 °C (AccuMac .txt, runs past midnight)', () => {
  const parsed = parseAccuMacTxt(fixture('261203 105 deg.txt'), { recordingDate: '2026-12-03' });

  it('rolls the date over at midnight and says so', () => {
    expect(parsed.readings.at(-1).timestamp).toBe('2026-12-04T10:38:06');
    expect(parsed.issues.filter((i) => i.code === 'date_rollover')).toHaveLength(1);
  });

  it('matches the report: max 105.18, min 105.11, average 105.15 from 19 readings', () => {
    const { window } = windowFromMarkers(parsed.readings);
    expect(window).toEqual({ start: '2026-12-03T18:00:29', end: '2026-12-03T21:01:53' });
    const res = calculatePoint(parsed.readings, { ...PROFILE, window, setpoint: 105 });
    expect(res.readingCount).toBe(19);
    expect(res.rounded).toEqual({ max: '105.18', min: '105.11', mean: '105.15' });
    expect(res.rows.find((r) => r.timestamp === '2026-12-03T18:40:49').roundedDeviation).toBe('0.11');
  });
});

describe('DOK55 set point 300 °C (testo 440 dP .csv)', () => {
  const parsed = parseTesto440Csv(fixtureUtf8('261204 300 deg.csv'), { dateFormat: 'MM-DD-YY' });
  const tc = parsed.readings.filter((r) => r.channel === '°C TC [498]');

  it('reads the instrument, channels and 22 rows', () => {
    expect(parsed.instrument).toEqual({ name: 'testo 440 dP', serialNo: '81221498' });
    expect(parsed.channels.map((c) => c.label)).toEqual(['°C TC [498]', 'hPa [498]']);
    expect(tc).toHaveLength(22);
    expect(tc[0].timestamp).toBe('2026-12-04T11:19:12');
  });

  it('flags that the header declares 24 points but the table has 22', () => {
    expect(parsed.issues).toContainEqual(expect.objectContaining({ code: 'count_mismatch', severity: 'warning' }));
  });

  it('matches the report: max 303.3, min 302.4, average 303.1 from 19 readings', () => {
    const window = { start: '2026-12-04T11:39:12', end: '2026-12-04T14:39:12' };
    const res = calculatePoint(tc, { ...PROFILE, window, setpoint: 300 });
    expect(res.readingCount).toBe(19);
    expect(res.reportDecimals).toBe(1);
    expect(res.rounded).toEqual({ max: '303.3', min: '302.4', mean: '303.1' });
    expect(res.rows[0]).toMatchObject({ roundedValue: '302.4', roundedDeviation: '2.4' });
    expect(res.issues).toEqual([]);
  });
});

describe('DOK55 windows from the start reading + 3 hours', () => {
  // The end = the reading closest to start + 3 h gives exactly the engineer's windows.
  it('50 °C: 11:37:14 → 14:37:21', () => {
    const parsed = parseAccuMacTxt(fixture('261203 50 deg.txt'), { recordingDate: '2026-12-03' });
    expect(windowFromStart(parsed.readings, '2026-12-03T11:37:14', 10800, 600).window).toEqual({ start: '2026-12-03T11:37:14', end: '2026-12-03T14:37:21' });
  });
  it('105 °C: 18:00:29 → 21:01:53', () => {
    const parsed = parseAccuMacTxt(fixture('261203 105 deg.txt'), { recordingDate: '2026-12-03' });
    expect(windowFromStart(parsed.readings, '2026-12-03T18:00:29', 10800, 600).window).toEqual({ start: '2026-12-03T18:00:29', end: '2026-12-03T21:01:53' });
  });
  it('300 °C: 11:39:12 → 14:39:12', () => {
    const parsed = parseTesto440Csv(fixtureUtf8('261204 300 deg.csv'));
    const tc = parsed.readings.filter((r) => r.channel === '°C TC [498]');
    expect(windowFromStart(tc, '2026-12-04T11:39:12', 10800, 600).window).toEqual({ start: '2026-12-04T11:39:12', end: '2026-12-04T14:39:12' });
  });
  it('refuses a start too late for 3 hours of data', () => {
    const parsed = parseTesto440Csv(fixtureUtf8('261204 300 deg.csv'));
    const tc = parsed.readings.filter((r) => r.channel === '°C TC [498]');
    const res = windowFromStart(tc, '2026-12-04T12:09:12', 10800, 600);
    expect(res.window).toBeNull();
    expect(res.issues[0].code).toBe('recording_too_short');
  });
  it('refuses a start that is not a reading', () => {
    const parsed = parseTesto440Csv(fixtureUtf8('261204 300 deg.csv'));
    expect(windowFromStart(parsed.readings, '2026-12-04T11:40:00', 10800, 600).issues[0].code).toBe('start_not_a_reading');
  });
});
