import { useCallback, useEffect, useMemo, useState } from 'react';
import { toSeconds } from '@agmp/calc-engine';
import { api } from '../api.js';
import { formatDateTime, formatDuration } from '../format.js';
import ErrorBox from './ErrorBox.jsx';
import IssueList from './IssueList.jsx';
import ReadingsTable from './ReadingsTable.jsx';
import DataInput from './DataInput.jsx';
import WindowGraph from './WindowGraph.jsx';
import { GridIcon, CheckIcon, WarningIcon } from './icons.jsx';

/**
 * Step 3, one set point: its data (file or typed), the recording window and the results.
 * The app picks the most stable window when the data is added. The engineer may choose another
 * start ("Change window", user decision 28 Dec 2026); the end follows from the recording length,
 * worked out by the server. "Use most stable" goes back to the app's choice.
 * All results come from the server.
 */
export default function SetPointCard({ jobId, setPoint, references, hours, intervalSeconds, onChanged }) {
  const reference = references.find((r) => r.id === setPoint.referenceId);
  const [readings, setReadings] = useState(null);
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  const [showReadings, setShowReadings] = useState(false);
  const [changing, setChanging] = useState(false);
  const [newStart, setNewStart] = useState('');

  const loadData = useCallback(async () => {
    setError('');
    try {
      setResults(await api.getResults(jobId, setPoint.id));
      setReadings(setPoint.data ? await api.getReadings(jobId, setPoint.id) : null);
    } catch (e) {
      setError(e.message);
    }
  }, [jobId, setPoint]);

  useEffect(() => { loadData(); }, [loadData]);

  /** Runs a change; returns false (and shows the message) if it failed. */
  async function run(action) {
    setError('');
    try {
      await action();
      await onChanged();
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    }
  }

  const data = setPoint.data;
  const auto = readings?.autoStart;

  // Starts that leave a full recording length after them, and the end each one gives (preview only:
  // the reading closest to start + length, as the server does; the server saves the real window).
  const duration = hours * 3600;
  const half = intervalSeconds / 2;
  const starts = useMemo(() => {
    const list = readings?.readings?.filter((r) => r.value !== null) ?? [];
    if (list.length === 0) return [];
    const secs = list.map((r) => toSeconds(r.timestamp));
    const last = secs[secs.length - 1];
    return list.map((r, i) => {
      if (secs[i] + duration > last + half) return null;
      let best = i;
      for (let j = i; j < list.length; j += 1) {
        if (Math.abs(secs[j] - secs[i] - duration) < Math.abs(secs[best] - secs[i] - duration)) best = j;
      }
      return { start: r.timestamp, end: list[best].timestamp, count: best - i + 1 };
    }).filter(Boolean);
  }, [readings, duration, half]);
  const preview = starts.find((s) => s.start === newStart);

  function openChange() {
    setNewStart(setPoint.window?.start ?? starts[0]?.start ?? '');
    setChanging(true);
  }
  async function saveWindow(start) {
    if (await run(() => api.setWindow(jobId, setPoint.id, start))) setChanging(false);
  }

  return (
    <>
      <ErrorBox message={error} />
      <div className="sp-grid">
        <section className="card">
          <div className="card-head">
            <h2>Readings</h2>
            <span className="muted small">{reference ? `${reference.name} (${reference.serialNo})` : 'No reference instrument chosen'}</span>
          </div>
          {reference && (
            <DataInput
              key={setPoint.id}
              reference={reference}
              data={data}
              readingCount={readings?.readingCount}
              intervalSeconds={intervalSeconds}
              onUpload={(file, recordingDate) => run(() => api.uploadDataFile(jobId, setPoint.id, file, recordingDate))}
              onManual={(recordingDate, rows) => run(() => api.saveManualReadings(jobId, setPoint.id, recordingDate, rows))}
            />
          )}
          {!reference && (
            <p className="check-box small">No reference instrument chosen for this set point. Choose it in step 2 (<a href={`#/jobs/${jobId}/2`}>Set points</a>) first.</p>
          )}
          {readings && <IssueList issues={readings.issues} />}
        </section>

        {readings && (
          <section className="card">
            <div className="card-head">
              <h2>Recording window</h2>
              {!changing && setPoint.window && SOURCE[setPoint.windowSource] && <span className={`tag ${setPoint.windowSource}`}>{SOURCE[setPoint.windowSource]}</span>}
              <span className="spacer" />
              {!changing && starts.length > 0 && <button type="button" className="small" onClick={openChange}>Change window</button>}
            </div>
            {changing ? (
              <div className="window-change">
                <div className="inline wrap">
                  <label>Start at
                    <select value={newStart} onChange={(e) => setNewStart(e.target.value)}>
                      {starts.map((s) => <option key={s.start} value={s.start}>{formatDateTime(s.start)}</option>)}
                    </select>
                  </label>
                  {preview && <span className="muted small window-ends">Ends {formatDateTime(preview.end)} · {preview.count} readings</span>}
                </div>
                {preview && <WindowGraph readings={readings.readings} window={preview} setpoint={setPoint.setpoint} tolerance={setPoint.tolerance} />}
                <div className="actions">
                  <button type="button" onClick={() => setChanging(false)}>Cancel</button>
                  {auto?.stable && <button type="button" onClick={() => saveWindow(auto.stable)}>Use most stable</button>}
                  <span className="spacer" />
                  <button type="button" className="primary" disabled={!preview} onClick={() => saveWindow(newStart)}>Save window</button>
                </div>
              </div>
            ) : setPoint.window ? (
              <>
                <div className="window-times">
                  <span className="badge start">START</span> <b>{formatDateTime(setPoint.window.start)}</b>
                  <span className="arrow">→</span>
                  <span className="badge end">END</span> <b>{formatDateTime(setPoint.window.end)}</b>
                </div>
                {results?.ready && <div className="muted small">{formatDuration(results.durationSeconds)} · {results.readingCount} readings</div>}
                <WindowGraph readings={readings.readings} window={setPoint.window} setpoint={setPoint.setpoint} tolerance={setPoint.tolerance} />
              </>
            ) : (
              <div className="check-box small">
                No recording window: the recording is shorter than {hours} hours.
                {auto?.issues.length > 0 && <IssueList issues={auto.issues} />}
              </div>
            )}
            <button type="button" className="small show-readings" onClick={() => setShowReadings((v) => !v)}>
              <GridIcon /> {showReadings ? 'Hide readings' : `Show all ${readings.readingCount} readings`}
            </button>
          </section>
        )}
      </div>

      {readings && showReadings && (
        <div className="card">
          <ReadingsTable readings={readings.readings} window={setPoint.window} setpoint={setPoint.setpoint} tolerance={setPoint.tolerance} />
        </div>
      )}

      {results?.ready && (
        <section className="card">
          <h2>Results</h2>
          <div className="figures">
            <Figure label="Maximum" value={results.rounded.max} />
            <Figure label="Minimum" value={results.rounded.min} />
            <Figure label="Average" value={results.rounded.mean} />
            <Figure label="Largest deviation" value={results.exact.largestDeviation} note={`tolerance ± ${results.tolerance}`} />
          </div>
          <p className={`result-line ${results.readingsOutsideTolerance > 0 ? 'bad' : 'ok'}`}>
            {results.readingsOutsideTolerance === 0 ? <CheckIcon /> : <WarningIcon />}
            {results.readingsOutsideTolerance === 0
              ? `All ${results.readingCount} readings are within ± ${results.tolerance} °C of the set point.`
              : `${results.readingsOutsideTolerance} of ${results.readingCount} readings are outside ± ${results.tolerance} °C of the set point.`}
          </p>
          <IssueList issues={results.issues} />
        </section>
      )}
    </>
  );
}

/** Where the window start came from. */
const SOURCE = {
  stable: 'Most stable stretch of the recording',
  moved: 'Starts a little after the first stable reading (earlier version)',
  marker: 'Starts at the (start) note in the file',
  engineer: 'Chosen by engineer',
};

function Figure({ label, value, note }) {
  return (
    <div className="figure">
      <div className="figure-label">{label}</div>
      <div className="figure-value">{value} °C</div>
      {note && <div className="figure-note">{note}</div>}
    </div>
  );
}
