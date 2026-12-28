import { useState } from 'react';
import { api } from '../api.js';
import ErrorBox from './ErrorBox.jsx';
import { referenceLabel } from '../format.js';
import { PlusIcon } from './icons.jsx';

/**
 * Add one set point, or (when the job has none) all points of the profile's test
 * (drying oven Performance Check: 50 / 105 / 300 °C) with the chosen reference.
 * New jobs already start with the test's points (server).
 * The reference can be changed per set point afterwards, until data is added.
 */
export default function AddSetPoints({ jobId, references, profile, onAdded, showTests = true }) {
  const [setpoint, setSetpoint] = useState('');
  const [tolerance, setTolerance] = useState(profile.defaultTolerance ?? '');
  // No reference chosen until the engineer picks one (user decision, 16 Dec 2026).
  const [referenceId, setReferenceId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Folded behind an "Add set point" button once the job has set points (less clutter).
  const [open, setOpen] = useState(showTests);

  async function add(points) {
    setBusy(true);
    setError('');
    try {
      for (const p of points) {
        await api.addSetPoint(jobId, { setpoint: p.setpoint, tolerance: p.tolerance, referenceId });
      }
      setSetpoint('');
      setTolerance(profile.defaultTolerance ?? '');
      setOpen(showTests);
      await onAdded();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button type="button" className="add with-icon add-wide" onClick={() => setOpen(true)}><PlusIcon /> Add set point</button>
    );
  }

  return (
    <div className="add-setpoints">
      <h3>Add set points</h3>
      <div className="inline wrap">
        <label className="ref-field">Reference instrument
          <select className="ref-select" value={referenceId} onChange={(e) => setReferenceId(e.target.value)}>
            <option value="">Select reference instrument…</option>
            {references.map((r) => <option key={r.id} value={r.id}>{referenceLabel(r)}</option>)}
          </select>
        </label>
        <label>Set point (°C)<input value={setpoint} onChange={(e) => setSetpoint(e.target.value)} size={6} /></label>
        <label>Tolerance (± °C)<input value={tolerance} onChange={(e) => setTolerance(e.target.value)} size={6} /></label>
        <button type="button" className="primary" disabled={busy || !referenceId || !setpoint || !tolerance} onClick={() => add([{ setpoint, tolerance }])}>Add</button>
        {!showTests && <button type="button" onClick={() => setOpen(false)}>Cancel</button>}
      </div>
      {showTests && Object.keys(profile.tests ?? {}).length > 0 && (
      <div className="inline wrap">
        <span className="muted">Or add all points:</span>
        {Object.entries(profile.tests).map(([key, test]) => (
          <button key={key} type="button" disabled={busy || !referenceId} onClick={() => add(test.points)}>
            {test.label} ({test.points.map((p) => `${p.setpoint} ± ${p.tolerance}`).join(', ')} °C)
          </button>
        ))}
      </div>
      )}
      <ErrorBox message={error} />
    </div>
  );
}
