import { api } from '../api.js';
import { FileIcon } from './icons.jsx';

/**
 * Step 4: the results of every set point and the things to check, before opening the report.
 * The method and results text in the report are generated (exact issued wording); not edited here.
 */
export default function ReportStep({ job, results, reportText }) {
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

      <div className="report-cta">
        <a className="button primary big" href={api.reportUrl(job.id)} target="_blank" rel="noreferrer">
          <FileIcon /> Open report
        </a>
        <span className="muted small">Opens in a new tab. Print / Save as PDF from there.</span>
      </div>
    </>
  );
}
