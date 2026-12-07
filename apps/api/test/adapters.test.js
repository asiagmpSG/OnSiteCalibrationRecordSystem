import { describe, it, expect } from 'vitest';
import { parseAccuMacTxt } from '../src/modules/import/adapters/accumac-txt.js';
import { parseTesto440Csv } from '../src/modules/import/adapters/testo440-csv.js';
import { parseManualEntry } from '../src/modules/import/adapters/manual.js';
import { dateFromFilename, getAdapter } from '../src/modules/import/adapters/index.js';

describe('AccuMac .txt adapter edge cases', () => {
  it('requires a recording date', () => {
    expect(() => parseAccuMacTxt('Time  t(C)\r\n', {})).toThrow(TypeError);
  });

  it('flags unreadable lines and non-numeric values instead of dropping them silently', () => {
    const text = 'Time      t(C)\r\n10:00:00 +50.01\r\nhello\r\n10:10:00 ---\r\nend recording\r\n';
    const { readings, issues } = parseAccuMacTxt(text, { recordingDate: '2026-12-03' });
    expect(readings).toHaveLength(2);
    expect(readings[1].value).toBeNull();
    expect(issues.map((i) => i.code)).toEqual(['unreadable_line', 'not_a_number']);
  });

  it('warns about content after "end recording"', () => {
    const text = 'Time      t(C)\n10:00:00 +50.01\nend recording\n10:10:00 +50.02\n';
    expect(parseAccuMacTxt(text, { recordingDate: '2026-12-03' }).issues[0].code).toBe('content_after_end');
  });
});

describe('testo 440 .csv adapter edge cases', () => {
  it('rejects an unknown date format', () => {
    expect(() => parseTesto440Csv('', { dateFormat: 'YY-MM-DD' })).toThrow(TypeError);
  });

  it('reads DD-MM-YY when configured', () => {
    const text = 'Measured Points,Date,Time,℃ TC [1],\n1,04-12-26,10:00:00,50.1,\n';
    const { readings } = parseTesto440Csv(text, { dateFormat: 'DD-MM-YY' });
    expect(readings[0]).toMatchObject({ timestamp: '2026-12-04T10:00:00', value: '50.1', channel: '°C TC [1]' });
  });

  it('reports a missing data table as an error', () => {
    expect(parseTesto440Csv('Protocol Logger Mode,,\n').issues[0].code).toBe('table_missing');
  });
});

describe('manual entry', () => {
  it('builds readings and flags bad rows', () => {
    const { readings, issues } = parseManualEntry(
      [{ time: '23:50:00', value: '49.9' }, { time: '00:00:00', value: '50.0' }, { time: '25:00', value: '50' }, { time: '00:20:00', value: 'abc' }],
      { recordingDate: '2026-12-03' },
    );
    expect(readings[1].timestamp).toBe('2026-12-04T00:00:00');
    expect(issues.map((i) => i.code)).toEqual(['date_rollover', 'invalid_time', 'not_a_number']);
  });
});

describe('helpers', () => {
  it('suggests a date from a YYMMDD file name', () => {
    expect(dateFromFilename('261203 50 deg.txt')).toBe('2026-12-03');
    expect(dateFromFilename('cool_data.txt')).toBeNull();
  });
  it('looks up adapters by code', () => {
    expect(getAdapter('accumac-txt').extensions).toEqual(['.txt']);
    expect(() => getAdapter('nope')).toThrow();
  });
});
