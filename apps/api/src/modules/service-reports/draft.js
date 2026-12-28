/**
 * First draft of a service report, written from the job (user request, 28 Dec 2026). After that the
 * engineer edits everything on the page; the draft is not written again.
 *
 * Layout and wording from Asia GMP service reports SR251229P (VOL98) and SR260722ZX (VOL34):
 *   "-On-site Calibration completed on Vacuum Oven, Tagged VOL34 on 21 Jul 2026 – 22 Jul 2026"
 *   "-Temperature Performance check carried out at (35, 50, 110) Deg C"
 * Lines for work the app doesn't record (accuracy check, pressure calibration, PM) are typed by the engineer.
 */
import { formatDate } from '../reports/format.js';

/** "21 Jul 2026 – 22 Jul 2026", or one date: from the recording windows, else the calibration date. */
export function serviceDates(job) {
  const dates = [];
  for (const sp of job.setPoints ?? []) {
    if (sp.window?.start) dates.push(sp.window.start.slice(0, 10));
    if (sp.window?.end) dates.push(sp.window.end.slice(0, 10));
  }
  if (dates.length === 0 && job.calibrationDate) dates.push(job.calibrationDate);
  if (dates.length === 0) return { text: '', first: null, last: null };
  dates.sort();
  const first = dates[0];
  const last = dates[dates.length - 1];
  return { text: first === last ? formatDate(first) : `${formatDate(first)} – ${formatDate(last)}`, first, last };
}

/**
 * Suggested Service No. in the current pattern (user: "bound to change", so it is only a suggestion):
 * "SR" + yymmdd + the engineer's initials without the first word: R.Prakash → P (SR251229P),
 * Poh Zi Xing → ZX (SR260722ZX).
 */
export function suggestServiceNo(date, engineerName) {
  if (!date) return '';
  const words = String(engineerName ?? '').split(/[\s.]+/).filter(Boolean);
  const initials = words.slice(1).map((w) => w[0].toUpperCase()).join('');
  return `SR${date.slice(2, 4)}${date.slice(5, 7)}${date.slice(8, 10)}${initials}`;
}

const line = (t) => ({ type: 'p', runs: t ? [{ t }] : [] });

/** pm: the job's PM checklist, if filled in first: its Contact Person and Service Reference No. are used. */
export function draftServiceReport(job, profile, pm = null) {
  const dates = serviceDates(job);
  const eq = job.equipment ?? {};
  const points = (job.setPoints ?? []).map((sp) => String(sp.setpoint));
  const details = [line(`-On-site Calibration completed on ${eq.name || 'equipment'}${eq.tag ? `, Tagged ${eq.tag}` : ''}${dates.text ? ` on ${dates.text}` : ''}`)];
  if (points.length) {
    details.push(line(profile?.method === 'recording'
      ? `-Temperature Performance check carried out at (${points.join(', ')}) Deg C`
      : `-Temperature calibration carried out at (${points.join(', ')}) Deg C`));
  }
  details.push(line(''));
  return {
    fields: {
      serviceNo: pm?.fields?.serviceRefNo || suggestServiceNo(dates.first, job.engineer),
      organization: job.customer?.name ?? '',
      customerName: pm?.fields?.contactPerson ?? '',
      address: (job.customer?.addressLines ?? []).join(', '),
      servicedBy: job.engineer ?? '',
      serviceDate: dates.text,
      jobNo: job.jobNo ?? '',
      quotationNo: '',
      poNo: '',
      date: dates.last ? formatDate(dates.last) : '',
    },
    details,
    jobComplete: true,
    signature: null,
  };
}
