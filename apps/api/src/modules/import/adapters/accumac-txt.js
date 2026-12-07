import { addDays, isLocalDate } from '@agmp/calc-engine';
import { splitLines, makeReading, issue, normaliseTime } from './common.js';

/**
 * AccuMac precision thermometer, text export.
 *
 * Format seen in the DOK55 job (Dec 2026):
 *
 *   Time      t(C)
 *   11:07:13 +48.41
 *   11:37:14 +49.86 (start)      <- "(start)" / "(end)" typed in by the engineer
 *   ...
 *   end recording
 *
 * - Times only, no date: the recording date must be supplied.
 * - Recordings can run past midnight: when a time is earlier than the one
 *   before it, the date moves on one day and an info issue is recorded.
 * - Line endings are mixed (CR, CRLF, CR CR LF).
 */

const HEADER = /^Time\s+t\((C|F)\)\s*$/i;
const DATA = /^(\d{1,2}:\d{2}:\d{2})\s+(\S+)\s*(?:\((start|end)\))?\s*$/i;
const FOOTER = /^end recording\s*$/i;

/**
 * @param {string} text  File contents.
 * @param {Object} options
 * @param {string} options.recordingDate  "YYYY-MM-DD" date of the first reading.
 */
export function parseAccuMacTxt(text, options = {}) {
  const { recordingDate } = options;
  if (!isLocalDate(recordingDate)) {
    throw new TypeError('AccuMac files contain no date: recordingDate "YYYY-MM-DD" is required.');
  }

  const lines = splitLines(text);
  const readings = [];
  const issues = [];
  let channel = 't(C)';
  let unit = '°C';
  let headerFound = false;
  let footerFound = false;
  let date = recordingDate;
  let previousTime = null;

  lines.forEach((line, index) => {
    const sourceRow = index + 1;
    const trimmed = line.trim();
    if (trimmed === '') return;

    if (footerFound) {
      issues.push(issue('content_after_end', 'warning', `Line ${sourceRow} comes after "end recording" and was not read: "${trimmed}".`, sourceRow));
      return;
    }

    const header = HEADER.exec(trimmed);
    if (header) {
      headerFound = true;
      channel = `t(${header[1].toUpperCase()})`;
      unit = header[1].toUpperCase() === 'C' ? '°C' : '°F';
      return;
    }

    if (FOOTER.test(trimmed)) {
      footerFound = true;
      return;
    }

    const data = DATA.exec(trimmed);
    if (!data) {
      issues.push(issue('unreadable_line', 'warning', `Line ${sourceRow} could not be read: "${trimmed}".`, sourceRow));
      return;
    }

    const time = normaliseTime(data[1]);
    if (!time) {
      issues.push(issue('invalid_time', 'error', `Line ${sourceRow} has an invalid time "${data[1]}".`, sourceRow));
      readings.push(makeReading({ sourceRow, timestamp: null, rawText: data[2], channel }));
      return;
    }

    if (previousTime !== null && time < previousTime) {
      date = addDays(date, 1);
      issues.push(issue('date_rollover', 'info', `Line ${sourceRow}: time went from ${previousTime} to ${time}; treated as the next day (${date}).`, sourceRow));
    }
    previousTime = time;

    const reading = makeReading({
      sourceRow,
      timestamp: `${date}T${time}`,
      rawText: data[2],
      channel,
      marker: data[3] ? data[3].toLowerCase() : null,
    });
    if (reading.value === null) {
      issues.push(issue('not_a_number', 'error', `Line ${sourceRow} value "${data[2]}" is not a number.`, sourceRow));
    }
    readings.push(reading);
  });

  if (!headerFound) {
    issues.push(issue('header_missing', 'warning', 'The "Time  t(C)" header line was not found. Check this is an AccuMac export.'));
  }
  if (!footerFound) {
    issues.push(issue('footer_missing', 'info', 'No "end recording" line: the file may have been cut short.'));
  }
  if (unit !== '°C') {
    issues.push(issue('unit_not_celsius', 'error', `Readings are in ${unit}; only °C is supported.`));
  }

  return {
    format: 'accumac-txt',
    instrument: null,
    channels: [{ label: channel, unit }],
    metadata: {},
    readings,
    issues,
  };
}
