import { describe, it, expect } from 'vitest';
import { pmParameterStatus } from '../src/index.js';

describe('pmParameterStatus', () => {
  it('passes within tolerance, including the edge, with exact decimals', () => {
    expect(pmParameterStatus({ setPoint: '50', measured: '49.6', tolerance: '0.4' })).toBe('Pass');
    expect(pmParameterStatus({ setPoint: '50.0', measured: '52.0', tolerance: '2' })).toBe('Pass');
    expect(pmParameterStatus({ setPoint: '110', measured: '107.9', tolerance: '2' })).toBe('Fail');
  });
  it('is NA when not applicable and empty while values are missing', () => {
    expect(pmParameterStatus({ na: true })).toBe('NA');
    expect(pmParameterStatus({ setPoint: '50', measured: '', tolerance: '2' })).toBe('');
    expect(pmParameterStatus({ setPoint: '50', measured: 'abc', tolerance: '2' })).toBe('');
  });
});
