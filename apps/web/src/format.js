/** Display helpers for dates and times. Calculations are never done here. */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-12-04" or "2026-12-04T11:39:12" -> "04 Dec 2026" */
export function formatDate(value) {
  if (!value) return '';
  const [y, m, d] = value.slice(0, 10).split('-');
  return `${d} ${MONTHS[Number(m) - 1]} ${y}`;
}

/** "2026-12-03T11:37:14" -> "03 Dec 11:37:14" */
export function formatDateTime(value) {
  if (!value) return '';
  const [, m, d] = value.slice(0, 10).split('-');
  return `${d} ${MONTHS[Number(m) - 1]} ${value.slice(11, 19)}`;
}

/** 10807 -> "3:00:07" */
export function formatDuration(seconds) {
  const s = Math.round(seconds ?? 0);
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** A reference instrument as shown in lists: its name, with the serial number when there is one. */
export const referenceLabel = (r) => (r.serialNo ? `${r.name} (${r.serialNo})` : r.name);
