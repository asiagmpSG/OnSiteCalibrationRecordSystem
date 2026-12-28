import { useEffect, useState } from 'react';
import ReadingsGrid from './ReadingsGrid.jsx';
import { UploadIcon, GridIcon, FileIcon } from './icons.jsx';
import { formatDate } from '../format.js';

/** File type each reference instrument's export uses, and whether its file carries dates. */
const FORMATS = {
  'accumac-txt': { accept: '.txt', hasDates: false, label: 'AccuMac .txt' },
  'testo440-csv': { accept: '.csv', hasDates: true, label: 'testo 440 .csv' },
};

/**
 * Step 3, part 1: how the readings get in.
 * No data yet: two clear choices, "Upload instrument file" or "Enter readings manually".
 * Data in: a summary of it, and "Replace data" to start again (the window and results are
 * worked out again from the new data). Instruments set to "manual" only offer manual entry.
 */
export default function DataInput({ reference, data, readingCount, intervalSeconds, onUpload, onManual }) {
  const format = FORMATS[reference.importFormat];
  const [replacing, setReplacing] = useState(false);
  const [mode, setMode] = useState(format ? null : 'manual');

  async function done(action) {
    const ok = await action();
    if (ok !== false) { setReplacing(false); setMode(format ? null : 'manual'); }
  }

  if (data && !replacing) {
    return (
      <div className="data-summary">
        <span className="data-icon">{data.kind === 'file' ? <FileIcon /> : <GridIcon />}</span>
        <div className="data-text">
          {data.kind === 'file' ? (
            <>
              <div><span className="muted">Uploaded file</span> <b>{data.originalName}</b></div>
              <div className="muted small">
                First reading {formatDate(data.recordingDate) || 'dated in the file'} · {readingCount ?? '…'} readings · SHA-256 {data.sha256.slice(0, 12)}…
              </div>
            </>
          ) : (
            <>
              <div><span className="muted">Entered manually</span> <b>{data.rows.length} readings</b></div>
              <div className="muted small">First reading {formatDate(data.recordingDate)}</div>
            </>
          )}
        </div>
        <button type="button" onClick={() => { setReplacing(true); setMode(format ? null : 'manual'); }}>Replace data</button>
      </div>
    );
  }

  return (
    <div className="data-input">
      {replacing && (
        <div className="replace-note">
          <span>Replacing the data works out the recording window and the results again.</span>
          <button type="button" className="small" onClick={() => setReplacing(false)}>Cancel</button>
        </div>
      )}

      {format && (
        <div className="choice-cards">
          <button type="button" className={`choice ${mode === 'file' ? 'on' : ''}`} onClick={() => setMode('file')}>
            <span className="choice-icon"><UploadIcon /></span>
            <span className="choice-title">Upload instrument file</span>
            <span className="choice-sub">{format.label} exported from {reference.name}</span>
          </button>
          <button type="button" className={`choice ${mode === 'manual' ? 'on' : ''}`} onClick={() => setMode('manual')}>
            <span className="choice-icon"><GridIcon /></span>
            <span className="choice-title">Enter readings manually</span>
            <span className="choice-sub">Type or paste the time and reading of each point</span>
          </button>
        </div>
      )}

      {mode === 'file' && format && <FileUpload format={format} onUpload={(file, date) => done(() => onUpload(file, date))} />}

      {mode === 'manual' && (
        <ReadingsGrid
          initialRows={data?.kind === 'manual' ? data.rows : undefined}
          initialDate={data?.kind === 'manual' ? data.recordingDate : undefined}
          intervalSeconds={intervalSeconds}
          hasData={Boolean(data)}
          onSave={(date, rows) => done(() => onManual(date, rows))}
        />
      )}
    </div>
  );
}

/**
 * Choose the instrument file with the button, or drag it onto the box (user request, 28 Dec 2026).
 * A dropped file of the wrong type is refused with a message; nothing is uploaded until "Upload".
 */
function FileUpload({ format, onUpload }) {
  const [file, setFile] = useState(null);
  const [recordingDate, setRecordingDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [dropError, setDropError] = useState('');

  // A file dropped next to the box would make the browser open it and leave the page: stop that.
  useEffect(() => {
    const stop = (e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); };
    window.addEventListener('dragover', stop);
    window.addEventListener('drop', stop);
    return () => { window.removeEventListener('dragover', stop); window.removeEventListener('drop', stop); };
  }, []);

  const allowed = String(format.accept ?? '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
  function pick(chosen) {
    setDropError('');
    if (!chosen) return;
    const name = chosen.name.toLowerCase();
    if (allowed.length && !allowed.some((ext) => name.endsWith(ext))) {
      setDropError(`"${chosen.name}" is not a ${allowed.join(' or ')} file.`);
      return;
    }
    setFile(chosen);
  }
  function onDrop(e) {
    e.preventDefault();
    setDragging(false);
    const files = e.dataTransfer?.files;
    pick(files?.[0]);
    if (files?.length > 1 && files[0]) setDropError('Drop one file at a time; the first one was taken.');
  }

  async function upload() {
    setBusy(true);
    await onUpload(file, recordingDate);
    setBusy(false);
  }

  return (
    <div className="upload-panel">
      <label
        className={`file-drop${dragging ? ' dragging' : ''}${file ? ' has-file' : ''}`}
        onDragEnter={(e) => { e.preventDefault(); setDragging(true); }}
        onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false); }}
        onDrop={onDrop}
      >
        <input type="file" accept={format.accept} onChange={(e) => pick(e.target.files[0] ?? null)} />
        <span className="file-drop-icon"><UploadIcon /></span>
        {file ? (
          <span><b>{file.name}</b><span className="muted small"> · ready to upload (click to choose another)</span></span>
        ) : (
          <span>{dragging ? <b>Drop the file here</b> : <><b>Drag the file here</b> or <span className="file-drop-link">choose file</span></>}<span className="muted small"> ({format.accept})</span></span>
        )}
      </label>
      {dropError && <p className="error-box small">{dropError}</p>}
      {!format.hasDates && (
        <label className="inline-label">
          Date of first reading
          <input type="date" value={recordingDate} onChange={(e) => setRecordingDate(e.target.value)} />
          <span className="muted small">only if the file name doesn't start with it (e.g. 261203 …)</span>
        </label>
      )}
      <div>
        <button type="button" className="primary" disabled={!file || busy} onClick={upload}>
          {busy ? 'Uploading…' : 'Upload'}
        </button>
      </div>
    </div>
  );
}
