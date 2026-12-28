import { Dec, isNumericString } from './decimal.js';

/**
 * PM checklist, temperature / humidity check (Asia GMP PM form, "Parameter | Set Point | Measured |
 * Tolerance | Status"): Pass when |measured − set point| ≤ tolerance, otherwise Fail.
 * Exact decimal arithmetic (49.6 against 50 ± 0.4 is a Pass, not a floating-point Fail).
 * Returns 'NA' when the row is marked not applicable, '' while a value is still missing or not a number.
 */
export function pmParameterStatus({ na, setPoint, measured, tolerance } = {}) {
  if (na) return 'NA';
  if (![setPoint, measured, tolerance].every((v) => isNumericString(String(v ?? '')))) return '';
  const tol = new Dec(String(tolerance).trim()).abs();
  const diff = new Dec(String(measured).trim()).minus(new Dec(String(setPoint).trim())).abs();
  return diff.lte(tol) ? 'Pass' : 'Fail';
}
