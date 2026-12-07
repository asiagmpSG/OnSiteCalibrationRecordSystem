import { parseAccuMacTxt } from './accumac-txt.js';
import { parseTesto440Csv } from './testo440-csv.js';
import { parseManualEntry } from './manual.js';

/**
 * Registry of import formats. Each reference instrument is linked to one format
 * code in the database, so the application knows how to read its files.
 *
 * Adding a new instrument export = one new adapter file + one entry here.
 * An Excel adapter will be added once a real Excel export is available.
 */
export const adapters = {
  'accumac-txt': {
    label: 'AccuMac thermometer (.txt export)',
    extensions: ['.txt'],
    needsRecordingDate: true,
    parse: parseAccuMacTxt,
  },
  'testo440-csv': {
    label: 'testo 440 dP logger (.csv export)',
    extensions: ['.csv'],
    needsRecordingDate: false,
    parse: parseTesto440Csv,
  },
  manual: {
    label: 'Manual entry',
    extensions: [],
    needsRecordingDate: true,
    parse: parseManualEntry,
  },
};

export function getAdapter(code) {
  const adapter = adapters[code];
  if (!adapter) throw new Error(`Unknown import format "${code}".`);
  return adapter;
}

export { dateFromFilename } from './common.js';
