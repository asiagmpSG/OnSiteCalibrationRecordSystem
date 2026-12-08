/**
 * Where jobs and units stand, from the jobs list the server sends (display only).
 *
 * A job is
 *   'progress'   set points or readings still to do
 *   'signature'  every set point has a recording window, but not signed by both
 *   'done'       complete and signed by the engineer and the approving officer
 */
export function jobState(job) {
  const { setPoints = 0, withWindow = 0 } = job.progress ?? {};
  const signed = job.signed?.engineer && job.signed?.approvingOfficer;
  if (setPoints === 0) return { key: 'progress', step: 2, label: 'Set points needed', segments: ['done', 'todo', 'todo', 'todo'] };
  if (withWindow < setPoints) {
    return { key: 'progress', step: 3, label: `Readings ${withWindow} of ${setPoints}`, segments: ['done', 'done', withWindow > 0 ? 'part' : 'todo', 'todo'] };
  }
  if (!signed) return { key: 'signature', step: 4, label: 'Waiting for signature', segments: ['done', 'done', 'done', 'part'] };
  return { key: 'done', step: 4, label: 'Signed', segments: ['done', 'done', 'done', 'done'] };
}

/**
 * Where one unit (e.g. oven DOK55) stands, from its jobs (newest first):
 *   key   'calibrated' | 'signature' | 'progress' | 'none'
 *   last / due   calibration and recalibration dates of its latest signed job
 */
export function unitStatus(unit, jobs) {
  // Jobs made from the register carry the unit's id; older or typed-in ones are matched by customer and tag.
  const own = jobs.filter((j) => j.equipmentId === unit.id
    || (!j.equipmentId && j.equipment?.tag === unit.tag && j.customer === unit.customer.name));
  const done = own.filter((j) => jobState(j).key === 'done')
    .sort((a, b) => String(b.calibrationDate ?? '').localeCompare(String(a.calibrationDate ?? '')));
  const dates = { last: done[0]?.calibrationDate ?? null, due: done[0]?.recalibrationDate ?? null, lastJob: done[0] ?? null };
  const latest = own[0];
  if (!latest) return { key: 'none', label: 'Not calibrated yet', jobs: own, ...dates };
  const state = jobState(latest).key;
  if (state === 'progress') return { key: 'progress', label: 'In progress', jobs: own, openJob: latest, ...dates };
  if (state === 'signature') return { key: 'signature', label: 'Waiting for signature', jobs: own, openJob: latest, ...dates };
  return { key: 'calibrated', label: 'Calibrated', jobs: own, ...dates };
}

/** Customers from the equipment register (the customer is stored on each unit). */
export function customersFrom(equipment) {
  const map = new Map();
  for (const item of equipment) {
    const key = item.customer.name;
    if (!map.has(key)) map.set(key, { name: key, sample: item, units: [] });
    map.get(key).units.push(item);
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Address of a customer page, and of one equipment type of a customer. */
export const customerHref = (name) => `#/customers/${encodeURIComponent(name)}`;
export const typeHref = (customer, type) => `#/customers/${encodeURIComponent(customer)}/${encodeURIComponent(type)}`;
