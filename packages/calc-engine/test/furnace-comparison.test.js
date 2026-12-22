import { describe, it, expect } from 'vitest';
import { compareDisplayAndReference } from '../src/index.js';

const rows = (pairs) => [450, 800, 1025].map((setPoint, i) => ({ setPoint, display: pairs[i][0], reference: pairs[i][1] }));

describe('compareDisplayAndReference (furnace: display a vs thermocouple b)', () => {
  it('gives a − b with its sign, to the larger number of decimals', () => {
    const r = compareDisplayAndReference(rows([['452', '448.6'], ['801', '805.2'], ['1025', '1019.8']]), '25');
    expect(r.rows.map((x) => x.difference)).toEqual(['3.4', '-4.2', '5.2']);
    expect(r.complete).toBe(true);
    expect(r.allPass).toBe(true);
    expect(r.largestDifference).toEqual({ setPoint: '1025', difference: '5.2' });
  });

  it('prints a zero difference without a sign', () => {
    const r = compareDisplayAndReference([{ setPoint: 450, display: '450.0', reference: '450.0' }], 25);
    expect(r.rows[0].difference).toBe('0.0');
  });

  it('fails when the display is outside set point ± tolerance', () => {
    const r = compareDisplayAndReference([{ setPoint: 450, display: '476', reference: '460' }], '25');
    expect(r.rows[0]).toMatchObject({ aWithin: false, bWithin: true, diffWithin: true, pass: false });
    expect(r.allPass).toBe(false);
    expect(r.failed).toBe(1);
  });

  it('fails when the thermocouple is outside set point ± tolerance', () => {
    const r = compareDisplayAndReference([{ setPoint: 800, display: '800', reference: '774.9' }], '25');
    expect(r.rows[0]).toMatchObject({ aWithin: true, bWithin: false, diffWithin: false, pass: false });
  });

  it('fails when a − b is outside ± tolerance even if a and b are each in range', () => {
    const r = compareDisplayAndReference([{ setPoint: 1025, display: '1049', reference: '1001' }], '25');
    expect(r.rows[0]).toMatchObject({ aWithin: true, bWithin: true, diffWithin: false, pass: false, difference: '48' });
  });

  it('treats exactly the tolerance as within', () => {
    const r = compareDisplayAndReference([{ setPoint: 450, display: '475', reference: '450' }], '25');
    expect(r.rows[0]).toMatchObject({ aWithin: true, diffWithin: true, pass: true, difference: '25' });
  });

  it('uses the tolerance given (edited per unit)', () => {
    const r = compareDisplayAndReference([{ setPoint: 450, display: '455', reference: '450' }], '3');
    expect(r.rows[0].pass).toBe(false);
  });

  it('refuses text that is not a number and does not guess', () => {
    const r = compareDisplayAndReference([{ setPoint: 450, display: '45O', reference: '450' }], '25');
    expect(r.rows[0].difference).toBeNull();
    expect(r.complete).toBe(false);
    expect(r.allPass).toBeNull();
    expect(r.issues[0]).toMatchObject({ severity: 'error' });
  });

  it('is incomplete while readings are missing', () => {
    const r = compareDisplayAndReference(rows([['452', '448.6'], ['', ''], ['', '']]), '25');
    expect(r.complete).toBe(false);
    expect(r.allPass).toBeNull();
    expect(r.issues[0].severity).toBe('warning');
  });
});
