import { useState } from 'react';
import { api } from '../api.js';
import ErrorBox from './ErrorBox.jsx';
import { referenceLabel } from '../format.js';
import AddSetPoints from './AddSetPoints.jsx';
import { PencilIcon, TrashIcon, CheckIcon, ClearIcon } from './icons.jsx';

/**
 * Step 2: the set points of the job, their reference instruments,
 * and how long each set point is recorded: 3 h, 4 h, or any other length typed under "Other"
 * (user decision 28 Dec 2026; the box only shows when "Other" is chosen).
 */
export default function SetPointsStep({ job, references, profile, onSaveJob, onChanged }) {
  const [error, setError] = useState('');
  const recording = profile.method === 'recording';
  const hours = job.recordingHours ?? (recording ? profile.recording.durationSeconds / 3600 : null);
  const options = recording ? (profile.recording.durationOptionsHours ?? [hours]) : [];
  const [other, setOther] = useState(recording && !options.includes(hours));
  const [otherHours, setOtherHours] = useState(recording && !options.includes(hours) ? String(hours) : '');
  const saveOther = () => {
    const h = Number(otherHours);
    if (otherHours.trim() === '' || h === hours) return;
    run(() => onSaveJob({ recordingHours: h }));
  };

  async function run(action) {
    setError('');
    try {
      await action();
      await onChanged();
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <div className="card">
      <div className="row-between">
        <h2>Set points</h2>
        {recording && <div className="recording-choice">
          <span className="muted">Recording per set point</span>
          <div className="segmented">
            {options.map((h) => (
              <button key={h} type="button" className={!other && h === hours ? 'on' : ''} onClick={() => { setOther(false); setOtherHours(''); run(() => onSaveJob({ recordingHours: h })); }}>
                {h} h
              </button>
            ))}
            <button type="button" className={other ? 'on' : ''} onClick={() => setOther(true)}>Other</button>
          </div>
          {other && (
            <label className="other-hours">
              <input
                inputMode="decimal"
                aria-label="Recording length in hours"
                autoFocus={!otherHours}
                value={otherHours}
                onChange={(e) => setOtherHours(e.target.value)}
                onBlur={saveOther}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); saveOther(); } }}
              /> h
            </label>
          )}
        </div>}
      </div>
      <p className="muted small">
        {recording
          ? `Readings every ${profile.recording.intervalSeconds / 60} minutes for ${hours} hours per set point, after the oven has stabilised.`
          : profile.method === 'single'
            ? `One reading of the display and the thermocouple per set point, after at least ${profile.stabiliseMinutes ?? 30} minutes stabilisation. A new job starts with the set points stored on the unit.`
            : 'Reference and display read every 5 minutes for 15 minutes per set point, after the bath has stabilised. A new job starts with the set points stored on the unit.'}
      </p>

      <ErrorBox message={error} />

      {references.length === 0 && (
        <p className="muted">Add the reference instruments first on the <a href="#/references">Reference instruments</a> page.</p>
      )}

      {job.setPoints.length > 0 && (
        <table className="list compact setpoints-table">
          <thead><tr><th>Set point</th><th>Tolerance</th><th>Reference instrument</th><th className="act" /></tr></thead>
          <tbody>
            {job.setPoints.map((sp) => (
              <SetPointRow key={sp.id} job={job} setPoint={sp} references={references} run={run} />
            ))}
          </tbody>
        </table>
      )}

      {references.length > 0 && (
        <AddSetPoints key={job.setPoints.length === 0 ? 'empty' : 'has'} jobId={job.id} references={references} profile={profile} onAdded={onChanged} showTests={job.setPoints.length === 0} />
      )}
    </div>
  );
}

function SetPointRow({ job, setPoint, references, run }) {
  const [editing, setEditing] = useState(false);
  const [setpoint, setSetpoint] = useState(setPoint.setpoint);
  const [tolerance, setTolerance] = useState(setPoint.tolerance);
  const [referenceId, setReferenceId] = useState(setPoint.referenceId ?? references[0]?.id ?? '');
  const reference = references.find((r) => r.id === setPoint.referenceId);

  if (!editing) {
    return (
      <tr>
        <td className="sp-cell"><b>{setPoint.setpoint} °C</b></td>
        <td className="tol-cell">± {setPoint.tolerance} °C</td>
        <td className="ref-cell">
          {reference ? referenceLabel(reference) : (
            <select
              className="needs-choice ref-select"
              aria-label={`Reference instrument for ${setPoint.setpoint} °C`}
              value=""
              onChange={(e) => e.target.value && run(() => api.updateSetPoint(job.id, setPoint.id, { setpoint: setPoint.setpoint, tolerance: setPoint.tolerance, referenceId: e.target.value }))}
            >
              <option value="">Choose reference instrument…</option>
              {references.map((r) => <option key={r.id} value={r.id}>{referenceLabel(r)}</option>)}
            </select>
          )}
          {setPoint.data && <span className="muted small"> · has data</span>}
        </td>
        <td className="act">
          <button type="button" className="icon" title="Edit" onClick={() => setEditing(true)}><PencilIcon /></button>
          <button
            type="button"
            className="icon"
            title="Remove set point"
            onClick={() => window.confirm(`Remove set point ${setPoint.setpoint} °C? Uploaded files are kept on disk.`) && run(() => api.deleteSetPoint(job.id, setPoint.id))}
          >
            <TrashIcon />
          </button>
        </td>
      </tr>
    );
  }
  return (
    <tr>
      <td className="sp-cell"><input value={setpoint} onChange={(e) => setSetpoint(e.target.value)} size={5} /> °C</td>
      <td className="tol-cell">± <input value={tolerance} onChange={(e) => setTolerance(e.target.value)} size={4} /> °C</td>
      <td className="ref-cell">
        <select className="ref-select" value={referenceId} onChange={(e) => setReferenceId(e.target.value)} disabled={Boolean(setPoint.data)} title={setPoint.data ? "The reference can't change once data is added" : ''}>
          {references.map((r) => <option key={r.id} value={r.id}>{referenceLabel(r)}</option>)}
        </select>
      </td>
      <td className="act">
        <button type="button" className="icon" title="Save" onClick={() => run(async () => { await api.updateSetPoint(job.id, setPoint.id, { setpoint, tolerance, referenceId }); setEditing(false); })}><CheckIcon /></button>
        <button type="button" className="icon" title="Cancel" onClick={() => setEditing(false)}><ClearIcon /></button>
      </td>
    </tr>
  );
}
