/**
 * PM checklist content: what the screen saves, checked here.
 *   { date: 'YYYY-MM-DD' | '', frequency: one of the checklist's frequencies | null,
 *     items: ['pass' | 'fail' | 'na' | null, …] (one per checklist item, in order),
 *     parameters: { temperature: { na, setPoint, measured, tolerance }, humidity: {…} },
 *     remarks: text }
 * Numbers are kept as typed (traceability); the Status column is worked out, never stored.
 */
import { isLocalDate, isNumericString, pmParameterStatus } from '@agmp/calc-engine';
import { badRequest } from '../../lib/errors.js';
import { serviceDates } from '../service-reports/draft.js';

const ANSWERS = ['pass', 'fail', 'na'];

const numberText = (value, where) => {
  const t = String(value ?? '').trim();
  if (t !== '' && !isNumericString(t)) throw badRequest(`${where} must be a number.`);
  return t.slice(0, 20);
};

export function cleanPm(body, checklist) {
  const date = checklist.askDate ? String(body?.date ?? '').trim() : '';
  if (date && !isLocalDate(date)) throw badRequest('PM date must be a date.');
  const frequency = checklist.frequencies ? body?.frequency ?? null : null;
  if (frequency !== null && !checklist.frequencies.includes(frequency)) throw badRequest('Choose a PM frequency from the list.');
  const fields = Object.fromEntries(checklist.fields.map((f) => {
    const v = body?.fields?.[f.key];
    if (v !== undefined && v !== null && typeof v !== 'string') throw badRequest(`"${f.label}" must be text.`);
    return [f.key, String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 200)];
  }));
  const items = checklist.items.map((_, i) => {
    const a = Array.isArray(body?.items) ? body.items[i] : null;
    if (a !== null && a !== undefined && !ANSWERS.includes(a)) throw badRequest(`Item ${i + 1}: answer Pass, Fail or NA.`);
    return a ?? null;
  });
  const parameters = {};
  for (const p of checklist.parameters) {
    const v = body?.parameters?.[p.key] ?? {};
    parameters[p.key] = v.na === true
      ? { na: true, setPoint: '', measured: '', tolerance: '' }
      : {
        na: false,
        setPoint: numberText(v.setPoint, `${p.label} set point`),
        measured: numberText(v.measured, `${p.label} measured`),
        tolerance: numberText(v.tolerance, `${p.label} tolerance`),
      };
  }
  const remarks = String(body?.remarks ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, 3000);
  return { fields, date, frequency, items, parameters, remarks };
}

/** What still stops the engineer from signing (empty = ready). */
export function missingForSigning(pm, checklist) {
  const missing = [];
  const unanswered = pm.items.map((a, i) => (a ? null : i + 1)).filter(Boolean);
  if (unanswered.length) missing.push(`Answer item${unanswered.length > 1 ? 's' : ''} ${unanswered.join(', ')}.`);
  if (pm.items.includes('fail') && !pm.remarks.trim()) missing.push('An item failed: say what was found in Remarks.');
  if (checklist.askDate && !pm.date) missing.push('Fill in the PM date.');
  if (checklist.frequencies && !pm.frequency) missing.push('Choose the PM frequency.');
  for (const p of checklist.parameters) {
    if (pmParameterStatus(pm.parameters[p.key]) === '') missing.push(`${p.label}: fill in set point, measured and tolerance, or mark it NA.`);
  }
  return missing;
}

/**
 * First PM checklist of a job: nothing answered yet. Service Reference No. = the service report's
 * number (or its suggested one); Contact Person = the service report's Customer Name (both editable); PM date (forms that have one) = the first calibration date.
 */
export function draftPm(job, profile, checklist, serviceNo = '', contactPerson = '') {
  const na = new Set(profile.pm.notApplicable ?? []);
  const parameters = Object.fromEntries(checklist.parameters.map((p) => [p.key, { na: na.has(p.key), setPoint: '', measured: '', tolerance: '' }]));
  const defaults = { serviceRefNo: serviceNo, contactPerson };
  return {
    fields: Object.fromEntries(checklist.fields.map((f) => [f.key, defaults[f.key] ?? ''])),
    date: checklist.askDate ? serviceDates(job).first ?? job.calibrationDate ?? '' : '',
    frequency: null,
    items: checklist.items.map(() => null),
    parameters,
    remarks: '',
    signature: null,
  };
}
