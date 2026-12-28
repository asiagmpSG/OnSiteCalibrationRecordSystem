import { useEffect, useState } from 'react';
import { compareWithDisplay } from '@agmp/calc-engine';
import { api } from '../api.js';
import { referenceLabel } from '../format.js';
import ErrorBox from './ErrorBox.jsx';
import { CheckIcon, WarningIcon } from './icons.jsx';

/**
 * Step 3 for a display-vs-reference test (water baths), one set point: after the bath has
 * stabilised, the reference and the bath display are read every 5 minutes for 15 minutes
 * (0, 5, 10, 15). The values are kept exactly as typed. Deviation (difference, no sign) and
 * Pass / Fail show as you type (user decision, 16 Dec 2026), using the same calculation-engine
 * function the server uses, so the screen can't disagree with the report. Only "Save readings"
 * stores them; the server works them out again on save, and the report uses the saved values.
 */
export default function BathReadingsCard({ jobId, setPoint, references, profile, onChanged }) {
  const reference = references.find((r) => r.id === setPoint.referenceId);
  const minutes = profile.display.minutes;
  const stored = (minute) => setPoint.data?.rows?.find((r) => r.minute === minute) ?? { reference: '', display: '' };
  const [rows, setRows] = useState(() => minutes.map((minute) => ({ minute, reference: stored(minute).reference, display: stored(minute).display })));
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(true);

  useEffect(() => {
    api.getResults(jobId, setPoint.id).then(setResults).catch((e) => setError(e.message));
  }, [jobId, setPoint]);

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
      const res = await api.saveBathReadings(jobId, setPoint.id, rows);
      setResults(res.results);
      setSaved(true);
      await onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  // As typed (live), or as saved: the same engine function either way.
  const live = compareWithDisplay(rows, setPoint.tolerance);
  const shown = saved && results?.rows ? results : live;
  const byMinute = new Map((shown.rows ?? []).map((r) => [r.minute, r]));

  return (
    <>
      <form className="card bath-card" onSubmit={save}>
        <div className="card-head">
          <h2>Readings at {setPoint.setpoint} °C</h2>
          <span className="muted small">{reference ? referenceLabel(reference) : 'No reference instrument chosen'}</span>
        </div>
        {!reference ? (
          <p className="check-box small">Choose the reference instrument for this set point in step 2 (<a href={`#/jobs/${jobId}/2`}>Set points</a>) first.</p>
        ) : (
          <>
            <p className="muted small">After the bath has stabilised, read the reference and the bath display every 5 minutes for 15 minutes.</p>
            <div className="scroll-x">
              <table className="list bath-table phone-cards">
                <thead>
                  <tr><th>Time (min)</th><th>Reference (°C)</th><th>Bath display (°C)</th><th>Deviation (°C)</th><th>Result</th></tr>
                </thead>
                <tbody>
                  {rows.map((row, i) => {
                    const r = byMinute.get(row.minute);
                    return (
                      <tr key={row.minute}>
                        <td className="c-sp"><b>{row.minute}</b><span className="cell-unit"> min</span></td>
                        <td className="c-a"><span className="cell-label" aria-hidden="true">Reference</span><input inputMode="decimal" aria-label={`Reference at ${row.minute} min`} value={row.reference} onChange={set(i, 'reference')} /></td>
                        <td className="c-b"><span className="cell-label" aria-hidden="true">Bath display</span><input inputMode="decimal" aria-label={`Bath display at ${row.minute} min`} value={row.display} onChange={set(i, 'display')} /></td>
                        <td className="c-diff"><span className="cell-label" aria-hidden="true">Deviation</span>{r?.deviation ?? <span className="muted">—</span>}</td>
                        <td className="c-res">
                          {r?.within === true && <span className="status ready">Pass</span>}
                          {r?.within === false && <span className="status fail">Fail</span>}
                          {(r?.within ?? null) === null && <span className="muted">—</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {!saved && (
              <p className="unsaved-note" role="status">
                <WarningIcon /> These readings are not saved yet. Press <b>Save readings</b> to keep them.
              </p>
            )}
            <div className="row-between">
              <span className="muted small">Deviation = difference between reference and display (no sign).</span>
              <button type="submit" className="primary" disabled={saving || saved}>{saving ? 'Saving…' : saved && setPoint.data ? 'Saved' : 'Save readings'}</button>
            </div>
          </>
        )}
        <ErrorBox message={error} />
      </form>

      {shown.complete && (
        <section className="card">
          <p className={`result-line ${shown.allWithin ? 'ok' : 'bad'}`}>
            {shown.allWithin ? <CheckIcon /> : <WarningIcon />}
            {shown.allWithin
              ? `Pass: all ${shown.rows.length} readings within ± ${setPoint.tolerance} °C`
              : `Fail: ${shown.outside} of ${shown.rows.length} readings outside ± ${setPoint.tolerance} °C`}
            {!saved && <span className="muted small"> (not saved yet)</span>}
          </p>
          <p className="muted small">Largest deviation {shown.largestDeviation} °C</p>
        </section>
      )}
    </>
  );
}
