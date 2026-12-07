/**
 * Shared shapes used by the import adapters and the calculation engine.
 * (JSDoc only: no runtime code.)
 *
 * @typedef {Object} Reading
 * One reading taken from a source file or typed in manually.
 * @property {number} sourceRow      1-based line or row number in the original file (0 for manual entry).
 * @property {string|null} timestamp Local time "YYYY-MM-DDTHH:mm:ss", or null if it could not be read.
 * @property {string} rawText        The value exactly as it appeared in the source, e.g. "+49.86".
 * @property {string|null} value     Normalised decimal string, e.g. "49.86", or null if not numeric.
 * @property {string} channel        Channel label from the source, e.g. "t(C)" or "°C TC [498]".
 * @property {'start'|'end'|null} marker  Start/end note written in the file by the engineer, if any.
 *
 * @typedef {Object} Issue
 * A problem found in the data. Issues are reported, never fixed silently.
 * @property {string} code           Machine-readable code, e.g. "interval_gap".
 * @property {'error'|'warning'|'info'} severity
 * @property {string} message        Plain-language explanation for the reviewer.
 * @property {number} [sourceRow]    Row in the original file, where relevant.
 *
 * @typedef {Object} TimeWindow
 * @property {string} start  Local timestamp of the first reading to include (inclusive).
 * @property {string} end    Local timestamp of the last reading to include (inclusive).
 */

export {};
