import { useState } from 'react';
import { api } from '../api.js';
import ErrorBox from './ErrorBox.jsx';
import { FileIcon } from './icons.jsx';

/**
 * Step 4: everything the report will say, before opening it.
 * Summary per set point, the method and results text (generated, or the engineer's own),
 * and the list of things to check.
 */
export default function ReportStep({ job, results, reportText, onSaveJob }) {
  const [error, setError] = useState('');

  async function saveText(changes) {
    setError('');
    try {
      await onSaveJob(changes);
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <>
      {reportText?.warnings.length > 0 ? (
        <div className="check-box">
          <b>Check before issuing ({reportText.warnings.length})</b>
          <ul>{reportText.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
        </div>
      ) : (
        <div className="ok-box">Nothing to check. The report is ready to print.</div>
      )}

      <div className="card">
        <h2>Results</h2>
        {results?.length ? (
          <table className="list compact">
            <thead>
              <tr><th>Set point</th><th>Maximum</th><th>Minimum</th><th>Average</th><th>Readings</th><th>All within tolerance</th></tr>
            </thead>
            <tbody>
              {results.map((r) => (
                <tr key={r.setPointId}>
                  <td><b>{r.setpoint} °C</b> <span className="muted">± {r.tolerance}</span></td>
                  {r.ready ? (
                    <>
                      <td>{r.rounded.max}</td>
                      <td>{r.rounded.min}</td>
                      <td>{r.rounded.mean}</td>
                      <td>{r.readingCount}</td>
                      <td>{r.readingsOutsideTolerance === 0 ? <span className="ok">Yes</span> : <span className="bad">No ({r.readingsOutsideTolerance} outside)</span>}</td>
                    </>
                  ) : (
                    <td colSpan={5} className="muted">{r.reason}</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p className="muted">No set points yet.</p>}
      </div>

      <div className="card">
        <h2>Report text</h2>
        <ErrorBox message={error} />
        <ReportText
          label="Method of calibration"
          value={job.methodText ?? ''}
          generated={reportText?.methodIsGenerated ? reportText.methodParagraphs : null}
          onSave={(methodText) => saveText({ methodText })}
        />
        <ReportText
          label="Results of calibration"
          value={job.resultsText ?? ''}
          generated={reportText?.resultsAreGenerated ? reportText.resultsParagraphs : null}
          onSave={(resultsText) => saveText({ resultsText })}
        />
      </div>

      <div className="report-cta">
        <a className="button primary big" href={api.reportUrl(job.id)} target="_blank" rel="noreferrer">
          <FileIcon /> Open report
        </a>
        <span className="muted small">Opens in a new tab. Print / Save as PDF from there.</span>
      </div>
    </>
  );
}

/**
 * One block of report text. Empty = generated (shown read-only).
 * "Edit text" copies the generated text into a box to change it; "Use generated text" goes back.
 */
function ReportText({ label, value, generated, onSave }) {
  const [draft, setDraft] = useState(null); // null = not editing
  const own = value.trim() !== '';

  return (
    <div className="report-text">
      <div className="report-text-head">
        <span>{label}</span>
        <span className="muted small">{own ? 'written by hand' : 'generated'}</span>
        <span className="spacer" />
        {draft === null && (
          <button type="button" className="small" onClick={() => setDraft(own ? value : (generated ?? []).join('\n\n'))}>Edit text</button>
        )}
        {draft === null && own && (
          <button type="button" className="small" onClick={() => onSave('')}>Use generated text</button>
        )}
      </div>
      {draft !== null ? (
        <>
          <textarea rows={6} value={draft} onChange={(e) => setDraft(e.target.value)} />
          <div className="actions">
            <button type="button" className="primary" onClick={async () => { await onSave(draft); setDraft(null); }}>Save text</button>
            <button type="button" onClick={() => setDraft(null)}>Cancel</button>
          </div>
        </>
      ) : (
        <div className="generated">
          {own ? value.split(/\n\s*\n/).map((p, i) => <p key={i}>{p}</p>) : generated?.map((p, i) => <p key={i}>{p}</p>)}
        </div>
      )}
    </div>
  );
}
