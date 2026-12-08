import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { formatDateTime, formatDuration } from '../format.js';
import ErrorBox from './ErrorBox.jsx';
import IssueList from './IssueList.jsx';
import ReadingsTable from './ReadingsTable.jsx';
import DataInput from './DataInput.jsx';
import { GridIcon, CheckIcon, WarningIcon } from './icons.jsx';

/**
 * Step 3, one set point: its data (file or typed), the recording window and the results.
 * The window is set by the app when the data is added and can't be changed here
 * (user decision); replacing the data works it out again.
 * All numbers come from the server; nothing is calculated here.
 */
export default function SetPointCard({ jobId, setPoint, references, hours, intervalSeconds, onChanged }) {
  const reference = references.find((r) => r.id === setPoint.referenceId);
  const [readings, setReadings] = useState(null);
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  const [showReadings, setShowReadings] = useState(false);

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
              {setPoint.window && SOURCE[setPoint.windowSource] && <span className={`tag ${setPoint.windowSource}`}>{SOURCE[setPoint.windowSource]}</span>}
            </div>
            {setPoint.window ? (
              <>
                <div className="window-times">
                  <span className="badge start">START</span> <b>{formatDateTime(setPoint.window.start)}</b>
                  <span className="arrow">→</span>
                  <span className="badge end">END</span> <b>{formatDateTime(setPoint.window.end)}</b>
                </div>
                {results?.ready && <div className="muted small">{formatDuration(results.durationSeconds)} · {results.readingCount} readings</div>}
                <WindowStrip readings={readings.readings} window={setPoint.window} />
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

/**
 * Where the window sits in the whole recording, as a shaded band on a strip
 * (display only: positions from the reading times).
 */
function WindowStrip({ readings, window }) {
  const times = readings.filter((r) => r.timestamp).map((r) => Date.parse(r.timestamp));
  if (times.length < 2) return null;
  const first = times[0];
  const span = times[times.length - 1] - first || 1;
  const left = ((Date.parse(window.start) - first) / span) * 100;
  const width = ((Date.parse(window.end) - Date.parse(window.start)) / span) * 100;
  return (
    <div className="window-strip" aria-hidden="true">
      <span style={{ left: `${left}%`, width: `${width}%` }} />
    </div>
  );
}

/** Where the window start came from. */
const SOURCE = {
  stable: 'Most stable stretch of the recording',
  moved: 'Starts a little after the first stable reading (earlier version)',
  marker: 'Starts at the (start) note in the file',
  engineer: 'Start chosen by hand (earlier version)',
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
