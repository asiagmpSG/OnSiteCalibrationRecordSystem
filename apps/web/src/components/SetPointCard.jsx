import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { formatDate, formatDateTime, formatDuration } from '../format.js';
import ErrorBox from './ErrorBox.jsx';
import IssueList from './IssueList.jsx';
import ReadingsTable from './ReadingsTable.jsx';
import DataInput from './DataInput.jsx';

/**
 * Step 3, one set point: its data (file or typed), the recording window and the results.
 * The window is chosen by its start only; the server sets the end to the reading
 * closest to start + the job's recording duration (3 or 4 hours).
 * All numbers come from the server; nothing is calculated here.
 */
export default function SetPointCard({ jobId, setPoint, references, hours, intervalSeconds, onChanged }) {
  const reference = references.find((r) => r.id === setPoint.referenceId);
  const [readings, setReadings] = useState(null);
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');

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

  async function run(action) {
    setError('');
    try {
      await action();
      await onChanged();
    } catch (e) {
      setError(e.message);
    }
  }

  const data = setPoint.data;
  const timed = readings?.readings.filter((r) => r.timestamp) ?? [];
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
        {data?.kind === 'file' && (
          <p className="small">
            <b>{data.originalName}</b> · first reading {formatDate(data.recordingDate) || 'dated in the file'}
            <span className="muted"> · {readings?.readingCount ?? '…'} readings · SHA-256 {data.sha256.slice(0, 12)}…</span>
          </p>
        )}
        {data?.kind === 'manual' && <p className="small">{data.rows.length} readings typed in, starting {formatDate(data.recordingDate)}.</p>}
        {reference && (
          <DataInput
            key={setPoint.id}
            reference={reference}
            hasData={Boolean(data)}
            manualData={data?.kind === 'manual' ? data : null}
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
          <div className="inline wrap">
            <label>
              Starts at
              <select
                value={setPoint.window?.start ?? ''}
                onChange={(e) => e.target.value && run(() => api.setWindowStart(jobId, setPoint.id, e.target.value))}
              >
                <option value="">Choose the first stable reading…</option>
                {timed.map((r) => (
                  <option key={`${r.sourceRow}-${r.timestamp}`} value={r.timestamp}>
                    {formatDateTime(r.timestamp)} · {r.value ?? r.rawText}
                    {r.timestamp === auto?.stable ? ' (stable)' : ''}
                    {r.marker === 'start' ? ' (start note)' : ''}
                  </option>
                ))}
              </select>
            </label>
            {setPoint.window && (
              <p className="window-summary">
                → ends at <b>{formatDateTime(setPoint.window.end)}</b>
                {results?.ready && <span className="muted"> · {formatDuration(results.durationSeconds)} · {results.readingCount} readings</span>}
              </p>
            )}
          </div>
          <div className="inline wrap start-source">
            {setPoint.window && SOURCE[setPoint.windowSource] && <span className={`tag ${setPoint.windowSource}`}>{SOURCE[setPoint.windowSource]}</span>}
            {auto?.stable && setPoint.window?.start !== auto.stable && (
              <button type="button" className="small" onClick={() => run(() => api.setWindowStart(jobId, setPoint.id, auto.stable))}>
                Use stable point ({formatDateTime(auto.stable)})
              </button>
            )}
            <span className="muted small">The end is the reading closest to {hours} hours after the start. You can choose any start from the list.</span>
          </div>
          {!setPoint.window && auto?.issues.length > 0 && <IssueList issues={auto.issues} />}
          <details className="all-readings">
            <summary>Show all {readings.readingCount} readings</summary>
            <ReadingsTable readings={readings.readings} window={setPoint.window} />
          </details>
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
  stable: 'Auto: first stable reading after the warm-up',
  marker: 'From the (start) note in the file',
  engineer: 'Chosen by you',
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
