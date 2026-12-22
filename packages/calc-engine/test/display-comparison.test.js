import { describe, it, expect } from 'vitest';
import { compareWithDisplay } from '../src/index.js';

const minutes = [0, 5, 10, 15];
const pairs = (refs, disps) => minutes.map((minute, i) => ({ minute, reference: refs[i], display: disps[i] }));

describe('compareWithDisplay (water bath: reference vs bath display)', () => {
  it('deviation = difference between reference and display, kept to the readings\' decimals', () => {
    const r = compareWithDisplay(pairs(['50.12', '50.08', '50.10', '50.11'], ['50.0', '50.0', '50.1', '50.0']), '1');
    expect(r.rows.map((x) => x.deviation)).toEqual(['0.12', '0.08', '0.00', '0.11']);
    expect(r.complete).toBe(true);
    expect(r.allWithin).toBe(true);
    expect(r.largestDeviation).toBe('0.12');
  });

  it('exactly ± tolerance passes; just over fails', () => {
    const r = compareWithDisplay(pairs(['31.0', '29.0', '31.01', '30.0'], ['30.0', '30.0', '30.0', '30.0']), '1');
    expect(r.rows.map((x) => x.within)).toEqual([true, true, false, true]);
    expect(r.allWithin).toBe(false);
    expect(r.outside).toBe(1);
    expect(r.largestDeviation).toBe('1.01');
  });

  it('deviation has no sign (reference below or above the display)', () => {
    const r = compareWithDisplay(pairs(['24.6', '24.7', '25.2', '24.7'], ['25.0', '25.0', '25.0', '25.0']), '1');
    expect(r.rows.map((x) => x.deviation)).toEqual(['0.4', '0.3', '0.2', '0.3']);
    expect(r.largestDeviation).toBe('0.4');
  });

  it('uses the tolerance entered for the set point', () => {
    const r = compareWithDisplay(pairs(['30.4', '30.6', '30.5', '30.5'], ['30.0', '30.0', '30.0', '30.0']), '0.5');
    expect(r.rows.map((x) => x.within)).toEqual([true, false, true, true]);
  });

  it('missing readings: not complete, no pass/fail', () => {
    const r = compareWithDisplay(pairs(['50.1', '', '50.0', '50.0'], ['50.0', '', '50.0', '50.0']), '1');
    expect(r.complete).toBe(false);
    expect(r.allWithin).toBe(null);
    expect(r.issues[0].severity).toBe('warning');
  });

  it('text that is not a number is reported, never guessed', () => {
    const r = compareWithDisplay(pairs(['50,1', '50.0', '50.0', '50.0'], ['50.0', '50.0', '50.0', '50.0']), '1');
    expect(r.rows[0].deviation).toBe(null);
    expect(r.issues[0].severity).toBe('error');
    expect(r.complete).toBe(false);
  });

  it('original text is kept as typed', () => {
    const r = compareWithDisplay(pairs(['+50.10', '50.08', '50.10', '50.11'], ['50.0', '50.0', '50.1', '50.0']), '1');
    expect(r.rows[0].reference).toBe('+50.10');
    expect(r.rows[0].deviation).toBe('0.10');
  });
});
