import { addDays, isLocalDate } from '@agmp/calc-engine';
import { makeReading, issue, normaliseTime } from './common.js';

/**
 * Manual entry: readings typed in by the engineer as rows of { time, value }.
 * Uses the same Reading shape and checks as file imports.
 * As with AccuMac files, a time earlier than the previous one moves to the next day.
 *
 * @param {{ time: string, value: string }[]} rows
 * @param {Object} options
 * @param {string} options.recordingDate  "YYYY-MM-DD" date of the first reading.
 * @param {string} [options.channel='manual']
 */
export function parseManualEntry(rows, options = {}) {
  const { recordingDate, channel = 'manual' } = options;
  if (!isLocalDate(recordingDate)) {
    throw new TypeError('recordingDate "YYYY-MM-DD" is required for manual entry.');
  }

  const readings = [];
  const issues = [];
  let date = recordingDate;
  let previousTime = null;

  rows.forEach((row, index) => {
    const sourceRow = index + 1;
    const time = normaliseTime(String(row.time ?? ''));
    const rawText = String(row.value ?? '').trim();

    if (!time) {
      issues.push(issue('invalid_time', 'error', `Row ${sourceRow}: "${row.time}" is not a time (hh:mm:ss).`, sourceRow));
      readings.push(makeReading({ sourceRow, timestamp: null, rawText, channel }));
      return;
    }
    if (previousTime !== null && time < previousTime) {
      date = addDays(date, 1);
      issues.push(issue('date_rollover', 'info', `Row ${sourceRow}: time went from ${previousTime} to ${time}; treated as the next day (${date}).`, sourceRow));
    }
    previousTime = time;

    const reading = makeReading({ sourceRow, timestamp: `${date}T${time}`, rawText, channel });
    if (reading.value === null) {
      issues.push(issue('not_a_number', 'error', `Row ${sourceRow}: "${rawText}" is not a number.`, sourceRow));
    }
    readings.push(reading);
  });

  return {
    format: 'manual',
    instrument: null,
    channels: [{ label: channel, unit: '°C' }],
    metadata: {},
    readings,
    issues,
  };
}
