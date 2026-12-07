import { parse } from 'csv-parse/sync';
import { makeReading, issue, normaliseTime, stripBom } from './common.js';

/**
 * testo 440 dP, "Protocol Logger Mode" CSV export.
 *
 * Format seen in the DOK55 job (Dec 2026):
 *   - Blocks of "Label:,,value" metadata (Interval, Measured Points, Start/Stop Time,
 *     Instrument Name, Instrument Serial No.).
 *   - A summary block (Mean / Max / Min) over the whole recording.
 *   - A table: "Measured Points,Date,Time,<channel>,<channel>"; one row per point.
 *   - Dates written as "12-04-26". The file name "261204 300 deg.csv" shows this is
 *     month first (4 Dec 2026).
 *
 * Also seen (Apr 2026 export "20260410_140406_log.csv"):
 *   - Dates written as "04/10/2026": slashes and a 4-digit year. The file name shows
 *     this is also month first (10 Apr 2026).
 *
 * The day/month order is a setting, because it can depend on the instrument's
 * regional settings. "MM-DD-YY" means month first, whatever the separator or year length.
 *   - "℃" in channel names is normalised to "°C".
 */

const DATE_FORMATS = {
  'MM-DD-YY': (a, b, c) => ({ month: a, day: b, year: c }),
  'DD-MM-YY': (a, b, c) => ({ day: a, month: b, year: c }),
};

/** "12-04-26", "12/04/26" or "04/10/2026" -> ISO date, using the configured day/month order. */
function parseDate(text, dateFormat) {
  const m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/.exec(text.trim());
  if (!m) return null;
  const { day, month, year } = DATE_FORMATS[dateFormat](+m[1], +m[2], m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const fullYear = year.length === 2 ? `20${year}` : year;
  return `${fullYear}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function cleanChannel(label) {
  return label.replace(/℃/g, '°C').trim();
}

/**
 * @param {string} text  File contents.
 * @param {Object} [options]
 * @param {'MM-DD-YY'|'DD-MM-YY'} [options.dateFormat='MM-DD-YY']
 */
export function parseTesto440Csv(text, options = {}) {
  const { dateFormat = 'MM-DD-YY' } = options;
  if (!DATE_FORMATS[dateFormat]) {
    throw new TypeError(`Unknown dateFormat "${dateFormat}". Use one of: ${Object.keys(DATE_FORMATS).join(', ')}.`);
  }

  const rows = parse(stripBom(text), { relax_column_count: true, skip_empty_lines: false, trim: true });
  const readings = [];
  const issues = [];
  const metadata = {};
  const summary = {};
  let channels = null;
  let summaryChannels = null;
  let inData = false;
  let dataRowCount = 0;

  rows.forEach((row, index) => {
    const sourceRow = index + 1;
    const first = row[0] ?? '';

    if (inData) {
      if (row.every((c) => c === '')) {
        inData = false;
        return;
      }
      if (!/^\d+$/.test(first)) {
        inData = false;
        return;
      }
      dataRowCount += 1;
      const date = parseDate(row[1] ?? '', dateFormat);
      const time = normaliseTime(row[2] ?? '');
      if (!date || !time) {
        issues.push(issue('invalid_date_time', 'error', `Row ${sourceRow} has an unreadable date/time "${row[1]} ${row[2]}".`, sourceRow));
      }
      channels.forEach((ch) => {
        const rawText = row[ch.column] ?? '';
        const reading = makeReading({ sourceRow, timestamp: date && time ? `${date}T${time}` : null, rawText, channel: ch.label });
        if (reading.value === null) {
          issues.push(issue('not_a_number', 'error', `Row ${sourceRow}, ${ch.label}: "${rawText}" is not a number.`, sourceRow));
        }
        readings.push(reading);
      });
      return;
    }

    if (first === 'Measured Points' && row[1] === 'Date' && row[2] === 'Time') {
      channels = row
        .map((label, column) => ({ label: cleanChannel(label), column }))
        .filter((c) => c.column >= 3 && c.label !== '');
      inData = true;
      return;
    }

    // Summary header: ",,,℃ TC [498],hPa [498]" just before Mean/Max/Min.
    if (first === '' && row[1] === '' && row[2] === '' && (row[3] ?? '') !== '' && !channels) {
      summaryChannels = row.map((label, column) => ({ label: cleanChannel(label), column })).filter((c) => c.column >= 3 && c.label !== '');
      return;
    }
    if (summaryChannels && ['Mean', 'Max', 'Min'].includes(first)) {
      summaryChannels.forEach((ch) => {
        summary[ch.label] = { ...(summary[ch.label] ?? {}), [first.toLowerCase()]: row[ch.column] };
      });
      return;
    }

    if (first.endsWith(':')) {
      metadata[first.slice(0, -1)] = row.slice(1).filter((c) => c !== '').join(' ');
    }
  });

  if (!channels) {
    issues.push(issue('table_missing', 'error', 'The "Measured Points, Date, Time" table was not found. Check this is a testo 440 logger export.'));
  }

  const declared = Number.parseInt(metadata['Measured Points'], 10);
  if (Number.isFinite(declared) && declared !== dataRowCount) {
    issues.push(issue('count_mismatch', 'warning', `The file header says ${declared} measured points but the table has ${dataRowCount} rows. The export may be incomplete.`));
  }

  return {
    format: 'testo440-csv',
    instrument: {
      name: metadata['Instrument Name'] ?? null,
      serialNo: metadata['Instrument Serial No.'] ?? null,
    },
    channels: (channels ?? []).map((c) => ({ label: c.label, unit: c.label.startsWith('°C') ? '°C' : c.label.split(' ')[0] })),
    metadata: { ...metadata, instrumentSummary: summary, dateFormat },
    readings,
    issues,
  };
}
