import { api } from '../api.js';
import { FileIcon, WarningIcon } from './icons.jsx';

/** hh:mm of an ISO time (display only). */
const time = (iso) => iso.slice(11, 16);

/**
 * Step 4: the results of every set point and the things to check, before opening the report.
 * The method and results text in the report are generated (exact issued wording); not edited here.
 */
export default function ReportStep({ job, results, reportText }) {
  return (
    <>
      {reportText?.warnings.length > 0 ? (
        <div className="check-box with-icon-row">
          <WarningIcon />
          <div>
            <b>Check before issuing ({reportText.warnings.length})</b>
            <ul>{reportText.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
          </div>
        </div>
      ) : (
        <div className="ok-box">Nothing to check. The report is ready to print.</div>
      )}

      <section className="card">
        <h2>Results</h2>
        {results?.length ? (
          <div className="scroll-x">
            <table className="list plain">
              <thead>
                <tr><th>Set point</th><th>Window</th><th>Max</th><th>Min</th><th>Average</th><th>Result</th></tr>
              </thead>
              <tbody>
                {results.map((r) => {
                  const win = job.setPoints.find((sp) => sp.id === r.setPointId)?.window;
                  return (
                    <tr key={r.setPointId}>
                      <td><b>{r.setpoint} °C</b> <span className="muted">± {r.tolerance}</span></td>
                      {r.ready ? (
                        <>
                          <td>{win ? `${time(win.start)} → ${time(win.end)} · ${r.readingCount}` : ''}</td>
                          <td>{r.rounded.max}</td>
                          <td>{r.rounded.min}</td>
                          <td>{r.rounded.mean}</td>
                          <td>
                            {r.readingsOutsideTolerance === 0
                              ? <span className="status ready">Within tolerance</span>
                              : <span className="status fail">{r.readingsOutsideTolerance} outside tolerance</span>}
                          </td>
                        </>
                      ) : (
                        <td colSpan={5} className="muted">{r.reason}</td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <p className="muted">No set points yet.</p>}
      </section>

      <section className="card report-card">
        <span className="report-icon"><FileIcon /></span>
        <div className="report-text">
          <div className="strong">Calibration report{job.reportNo ? ` ${job.reportNo}` : ''}</div>
          <div className="muted small">Opens in a new tab. Use Print → Save as PDF there.</div>
        </div>
        <a className="button primary big" href={api.reportUrl(job.id)} target="_blank" rel="noreferrer">Open report</a>
      </section>

    </>
  );
}
