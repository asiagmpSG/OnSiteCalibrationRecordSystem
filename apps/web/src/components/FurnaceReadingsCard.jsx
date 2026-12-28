import { useEffect, useState } from 'react';
import { compareDisplayAndReference } from '@agmp/calc-engine';
import { api } from '../api.js';
import { referenceLabel } from '../format.js';
import ErrorBox from './ErrorBox.jsx';
import { CheckIcon, WarningIcon } from './icons.jsx';

/**
 * Step 3 for one reading pair per set point (furnaces): after the furnace has stabilised for at
 * least 30 minutes at each set point, the LED display (a) and the thermocouple (b) are read once.
 * The values are kept exactly as typed. a − b (with its sign) and Pass / Fail show as you type,
 * using the same calculation-engine function the server uses, so the screen can't disagree with
 * the report. Pass only when a and b are each within set point ± tolerance and a − b is within
 * ± tolerance. Only "Save readings" stores them, together with the Comments for the report.
 */
export default function FurnaceReadingsCard({ job, references, onChanged }) {
  const [rows, setRows] = useState(() => job.setPoints.map((sp) => ({
    setPointId: sp.id, display: sp.data?.display ?? '', reference: sp.data?.reference ?? '',
  })));
  const [comments, setComments] = useState(job.comments ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(true);

  // Leaving or reloading the page with readings typed but not saved: the browser asks first.
  useEffect(() => {
    if (saved) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [saved]);

  const set = (i, field) => (e) => {
    setRows(rows.map((r, j) => (j === i ? { ...r, [field]: e.target.value } : r)));
    setSaved(false);
  };

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await api.saveFurnaceReadings(job.id, rows, comments);
      setSaved(true);
      await onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  // Each set point checked against its own set point and tolerance (as typed, or as saved: same values).
  const results = job.setPoints.map((sp, i) => compareDisplayAndReference(
    [{ setPoint: sp.setpoint, display: rows[i].display, reference: rows[i].reference }], sp.tolerance,
  ).rows[0]);
  const refs = [...new Set(job.setPoints.map((sp) => sp.referenceId))].map((id) => references.find((r) => r.id === id));
  const missingRef = job.setPoints.some((sp) => !sp.referenceId);
  const complete = results.length > 0 && results.every((r) => r.pass !== null);
  const failed = results.filter((r) => r.pass === false).length;
  let largest = null;
  results.forEach((r, i) => {
    if (r.difference === null) return;
    if (!largest || Math.abs(Number(r.difference)) > Math.abs(Number(largest.difference))) largest = { ...r, setpoint: job.setPoints[i].setpoint };
  });
  const tolerances = [...new Set(job.setPoints.map((sp) => String(sp.tolerance)))].join(', ± ');

  return (
    <>
      <form className="card bath-card" onSubmit={save}>
        <div className="card-head">
          <h2>Readings</h2>
          <span className="muted small">
            {refs.filter(Boolean).map(referenceLabel).join(' · ') || 'No reference instrument chosen'}
          </span>
        </div>
        {missingRef ? (
          <p className="check-box small">Choose the reference instrument for every set point in step 2 (<a href={`#/jobs/${job.id}/2`}>Set points</a>) first.</p>
        ) : (
          <>
            <p className="muted small">At each set point, let the furnace stabilise for at least 30 minutes, then enter the furnace LED display (a) and the thermocouple (b).</p>
            <div className="scroll-x">
              <table className="list bath-table furnace-table phone-cards">
                <thead>
                  <tr><th>Set point</th><th>LED display (a) °C</th><th>Thermocouple (b) °C</th><th>a − b</th><th>Checks</th><th>Result</th></tr>
                </thead>
                <tbody>
                  {job.setPoints.map((sp, i) => {
                    const r = results[i];
                    return (
                      <tr key={sp.id}>
                        <td className="c-sp"><b>{sp.setpoint} °C</b><div className="muted small">{sp.setpoint} ± {sp.tolerance}</div></td>
                        <td className="c-a"><span className="cell-label" aria-hidden="true">Display (a)</span><input inputMode="decimal" aria-label={`LED display at ${sp.setpoint} °C`} value={rows[i].display} onChange={set(i, 'display')} /></td>
                        <td className="c-b"><span className="cell-label" aria-hidden="true">Thermocouple (b)</span><input inputMode="decimal" aria-label={`Thermocouple at ${sp.setpoint} °C`} value={rows[i].reference} onChange={set(i, 'reference')} /></td>
                        <td className="c-diff"><span className="cell-label" aria-hidden="true">a − b</span><b>{r.difference ?? <span className="muted">—</span>}</b></td>
                        <td className="c-checks">
                          {r.pass === null ? <span className="muted">—</span> : (
                            <div className="checks">
                              <Check ok={r.aWithin} label="a in range" />
                              <Check ok={r.bWithin} label="b in range" />
                              <Check ok={r.diffWithin} label={`a − b ≤ ${sp.tolerance}`} />
                            </div>
                          )}
                        </td>
                        <td className="c-res">
                          {r.pass === true && <span className="status ready">Pass</span>}
                          {r.pass === false && <span className="status fail">Fail</span>}
                          {r.pass === null && <span className="muted">—</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

        <label className="comments-field">
          <b>Comments</b>
          <textarea rows={3} value={comments} placeholder="Leave empty if there is nothing to add. The report then prints NA." onChange={(e) => { setComments(e.target.value); setSaved(false); }} />
          <span className="muted small">Printed in the Comments box of the report.</span>
        </label>

        {!saved && (
          <p className="unsaved-note" role="status">
            <WarningIcon /> These readings are not saved yet. Press <b>Save readings</b> to keep them.
          </p>
        )}
        <div className="row-between">
          <span className="muted small">a − b keeps its sign. Tolerance from this furnace's settings.</span>
          <button type="submit" className="primary" disabled={saving || saved || missingRef}>
            {saving ? 'Saving…' : saved && job.setPoints.some((sp) => sp.data) ? 'Saved' : 'Save readings'}
          </button>
        </div>
        <ErrorBox message={error} />
      </form>

      {complete && (
        <section className="card">
          <p className={`result-line ${failed === 0 ? 'ok' : 'bad'}`}>
            {failed === 0 ? <CheckIcon /> : <WarningIcon />}
            {failed === 0
              ? `Pass: all ${results.length} set points within ± ${tolerances} °C`
              : `Fail: ${failed} of ${results.length} set points outside ± ${tolerances} °C`}
            {!saved && <span className="muted small"> (not saved yet)</span>}
          </p>
          {largest && <p className="muted small">Largest a − b: {largest.difference} °C at {largest.setpoint} °C</p>}
        </section>
      )}
    </>
  );
}

function Check({ ok, label }) {
  return <span className={`check-chip ${ok ? 'ok' : 'bad'}`}>{ok ? <CheckIcon /> : <WarningIcon />}{label}</span>;
}
