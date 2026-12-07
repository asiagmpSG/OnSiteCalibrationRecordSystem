import { useState } from 'react';
import ReadingsGrid from './ReadingsGrid.jsx';
import { UploadIcon, GridIcon } from './icons.jsx';

/** File type each reference instrument's export uses, and whether its file carries dates. */
const FORMATS = {
  'accumac-txt': { accept: '.txt', hasDates: false, label: 'AccuMac .txt' },
  'testo440-csv': { accept: '.csv', hasDates: true, label: 'testo 440 .csv' },
};

/**
 * Upload the instrument's file, or type the readings into a grid.
 * Instruments set to "manual" only offer the grid.
 */
export default function DataInput({ reference, hasData, manualData, intervalSeconds, onUpload, onManual }) {
  const format = FORMATS[reference.importFormat];
  const [mode, setMode] = useState(format && !manualData ? 'file' : 'manual');
  const [file, setFile] = useState(null);
  const [recordingDate, setRecordingDate] = useState('');
  const [busy, setBusy] = useState(false);

  async function upload() {
    setBusy(true);
    await onUpload(file, recordingDate);
    setBusy(false);
    setFile(null);
  }

  return (
    <div className="data-input">
      {format && (
        <div className="segmented" role="tablist">
          <button type="button" role="tab" aria-selected={mode === 'file'} className={mode === 'file' ? 'on' : ''} onClick={() => setMode('file')}>
            <UploadIcon /> Upload {format.label}
          </button>
          <button type="button" role="tab" aria-selected={mode === 'manual'} className={mode === 'manual' ? 'on' : ''} onClick={() => setMode('manual')}>
            <GridIcon /> Type readings
          </button>
        </div>
      )}

      {mode === 'file' && format && (
        <div className="inline wrap">
          <input type="file" accept={format.accept} onChange={(e) => setFile(e.target.files[0] ?? null)} />
          {!format.hasDates && (
            <label className="inline-label" title="Leave empty if the file name starts with the date, e.g. 261203 …">
              First reading on
              <input type="date" value={recordingDate} onChange={(e) => setRecordingDate(e.target.value)} />
            </label>
          )}
          <button type="button" className="primary" disabled={!file || busy} onClick={upload}>
            {busy ? 'Uploading…' : hasData ? 'Replace data' : 'Upload'}
          </button>
        </div>
      )}

      {mode === 'manual' && (
        <ReadingsGrid
          initialRows={manualData?.rows}
          initialDate={manualData?.recordingDate}
          intervalSeconds={intervalSeconds}
          hasData={hasData}
          onSave={onManual}
        />
      )}
    </div>
  );
}
