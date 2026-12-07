import { isNumericString, normaliseNumber } from '@agmp/calc-engine';

/**
 * Helpers shared by the import adapters.
 * Each adapter turns one source format into the same Reading shape
 * (see packages/calc-engine/src/types.js) plus a list of issues.
 */

/** Split text on any line ending: CRLF, CR, LF (instrument exports mix them). */
export function splitLines(text) {
  return text.split(/\r\n|\r|\n/);
}

/** Remove a UTF-8 byte-order mark if present. */
export function stripBom(text) {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/** Build a Reading from a raw value string. Non-numeric text gives value null. */
export function makeReading({ sourceRow, timestamp, rawText, channel, marker = null }) {
  const numeric = isNumericString(rawText);
  return {
    sourceRow,
    timestamp,
    rawText,
    value: numeric ? normaliseNumber(rawText) : null,
    channel,
    marker,
  };
}

export function issue(code, severity, message, sourceRow) {
  return sourceRow === undefined ? { code, severity, message } : { code, severity, message, sourceRow };
}

/** "hh:mm:ss" or "h:mm:ss" -> "hh:mm:ss", or null if not a valid time of day. */
export function normaliseTime(text) {
  const m = /^(\d{1,2}):(\d{2}):(\d{2})$/.exec(text.trim());
  if (!m) return null;
  const [h, min, s] = [+m[1], +m[2], +m[3]];
  if (h > 23 || min > 59 || s > 59) return null;
  return `${String(h).padStart(2, '0')}:${m[2]}:${m[3]}`;
}

/**
 * Date at the start of a file name, as engineers and instruments name their files:
 *   "261203 50 deg.txt"        YYMMDD   -> "2026-12-03"
 *   "20260410_140406_log.csv"  YYYYMMDD -> "2026-04-10"
 * The digits must be followed by a non-digit (or the end), so longer numbers are not misread.
 * Only a suggestion or a cross-check; never applied silently.
 */
export function dateFromFilename(filename) {
  const name = filename ?? '';
  const long = /^(\d{4})(\d{2})(\d{2})(?!\d)/.exec(name);
  const short = long ? null : /^(\d{2})(\d{2})(\d{2})(?!\d)/.exec(name);
  const m = long ?? short;
  if (!m) return null;
  const [mm, dd] = [+m[2], +m[3]];
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
  return `${long ? m[1] : `20${m[1]}`}-${m[2]}-${m[3]}`;
}
