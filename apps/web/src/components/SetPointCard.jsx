import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { formatDateTime, formatDuration } from '../format.js';
import ErrorBox from './ErrorBox.jsx';
import IssueList from './IssueList.jsx';
import ReadingsTable from './ReadingsTable.jsx';
import DataInput from './DataInput.jsx';
import { GridIcon } from './icons.jsx';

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
    <div className="setpoint">
      <div className="setpoint-head">
        <h3>{setPoint.setpoint} °C <span className="muted">± {setPoint.tolerance} °C</span></h3>
        <span className="muted">{reference ? `${reference.name} (${reference.serialNo})` : 'Reference instrument missing'}</span>
      </div>

      <ErrorBox message={error} />

      <section className="panel-section">
        <h4>1. Readings</h4>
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
        {readings && <IssueList issues={readings.issues} />}
      </section>

      {readings && (
        <section className="panel-section">
          <h4>2. Recording window ({hours} h)</h4>
          {setPoint.window ? (
            <div className="window-bar">
              <div className="window-times">
                <span className="badge start">START</span> <b>{formatDateTime(setPoint.window.start)}</b>
                <span className="arrow">→</span>
                <span className="badge end">END</span> <b>{formatDateTime(setPoint.window.end)}</b>
                {results?.ready && <span className="muted"> · {formatDuration(results.durationSeconds)} · {results.readingCount} readings</span>}
              </div>
              {SOURCE[setPoint.windowSource] && <span className={`tag ${setPoint.windowSource}`}>{SOURCE[setPoint.windowSource]}</span>}
            </div>
          ) : (
            <div className="check-box small">
              No recording window: the app couldn't find {hours} hours of stable readings in this data.
              {auto?.issues.length > 0 && <IssueList issues={auto.issues} />}
            </div>
          )}
          <button type="button" className="small show-readings" onClick={() => setShowReadings((v) => !v)}>
            <GridIcon /> {showReadings ? 'Hide readings' : `Show all ${readings.readingCount} readings`}
          </button>
          {showReadings && <ReadingsTable readings={readings.readings} window={setPoint.window} setpoint={setPoint.setpoint} tolerance={setPoint.tolerance} />}
        </section>
      )}

      {results?.ready && (
        <section className="panel-section">
          <h4>3. Results</h4>
          <div className="figures">
            <Figure label="Maximum" value={results.rounded.max} />
            <Figure label="Minimum" value={results.rounded.min} />
            <Figure label="Average" value={results.rounded.mean} />
            <Figure label="Largest deviation" value={results.exact.largestDeviation} note={`tolerance ± ${results.tolerance}`} />
          </div>
          <p className={results.readingsOutsideTolerance > 0 ? 'bad' : 'ok'}>
            {results.readingsOutsideTolerance === 0
              ? `All ${results.readingCount} readings are within ± ${results.tolerance} °C of the set point.`
              : `${results.readingsOutsideTolerance} of ${results.readingCount} readings are outside ± ${results.tolerance} °C of the set point.`}
          </p>
          <IssueList issues={results.issues} />
        </section>
      )}
    </div>
  );
}

/** Where the window start came from. */
const SOURCE = {
  stable: 'Starts at the first stable reading',
  moved: 'Starts a little after the first stable reading, so all readings are within tolerance',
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
