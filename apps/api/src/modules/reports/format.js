/** Small text helpers for the report page. */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Escape text for safe use inside HTML. Every value from data goes through this. */
export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** "2026-12-04" -> "04 Dec 2026". Empty string if no date. */
export function formatDate(date) {
  if (!date) return '';
  const [y, m, d] = date.slice(0, 10).split('-');
  return `${d} ${MONTHS[Number(m) - 1]} ${y}`;
}

/** "2026-12-03T11:37:14" -> "11:37:14" */
export function timeOf(timestamp) {
  return timestamp ? timestamp.slice(11, 19) : '';
}

/** "2026-12-03T11:37:14" -> "11:37" */
export function hourMinute(timestamp) {
  return timestamp ? timestamp.slice(11, 16) : '';
}

/** Setpoint with an explicit sign, as on the report: "50" -> "+50", "-20" -> "-20". */
export function signed(value) {
  return String(value).startsWith('-') ? String(value) : `+${value}`;
}

/** Join items as "a, b and c". */
export function joinWithAnd(items) {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

/** Split text into paragraphs on blank lines. */
export function paragraphs(text) {
  return String(text ?? '')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p !== '');
}
