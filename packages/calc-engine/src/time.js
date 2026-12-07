/**
 * Local timestamps are stored as "YYYY-MM-DDTHH:mm:ss" with no time zone,
 * because reference instruments record the local clock time on site.
 * These helpers do plain arithmetic on them and never apply a time zone.
 */

const LOCAL_TIMESTAMP = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/;
const LOCAL_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isLocalTimestamp(text) {
  return typeof text === 'string' && LOCAL_TIMESTAMP.test(text);
}

export function isLocalDate(text) {
  return typeof text === 'string' && LOCAL_DATE.test(text);
}

/** Seconds since 1970-01-01T00:00:00 for a local timestamp (no time zone applied). */
export function toSeconds(timestamp) {
  const m = LOCAL_TIMESTAMP.exec(timestamp);
  if (!m) throw new TypeError(`Invalid local timestamp: ${timestamp}`);
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) / 1000;
}

/** Add whole days to a local date "YYYY-MM-DD". */
export function addDays(date, days) {
  const m = LOCAL_DATE.exec(date);
  if (!m) throw new TypeError(`Invalid local date: ${date}`);
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + days));
  return d.toISOString().slice(0, 10);
}

/** Format a number of seconds as H:MM:SS, e.g. 10807 -> "3:00:07". */
export function formatDuration(seconds) {
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}
