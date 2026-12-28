import { api } from '../api.js';
import { FileIcon, WarningIcon, PencilIcon, CheckIcon } from './icons.jsx';

/** hh:mm of an ISO time (display only). */
const time = (iso) => iso.slice(11, 16);

/**
 * Step 4: the results of every set point and the things to check, before opening the report.
 * The method and results text in the report are generated (exact issued wording); not edited here.
 */
export default function ReportStep({ job, results, reportText, pm = null, pmStep = 2 }) {
  // Display-vs-reference results (water baths) have rows and Pass / Fail instead of max / min / average.
  const display = results?.some((r) => r.method === 'display');
  // One reading pair per set point (furnaces): display (a), thermocouple (b), a − b and Pass / Fail.
  const single = results?.some((r) => r.method === 'single');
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
            <table className="list plain stack">
              <thead>
                {single ? <tr><th>Set point</th><th>Display (a)</th><th>Thermocouple (b)</th><th>a − b</th><th>Result</th></tr> : display
                  ? <tr><th>Set point</th><th>Readings</th><th>Largest deviation</th><th>Result</th></tr>
                  : <tr><th>Set point</th><th>Window</th><th>Max</th><th>Min</th><th>Average</th><th>Result</th></tr>}
              </thead>
              <tbody>
                {results.map((r) => {
                  const win = job.setPoints.find((sp) => sp.id === r.setPointId)?.window;
                  if (single) {
                    return (
                      <tr key={r.setPointId}>
                        <td className="stack-head"><b>{r.setpoint} °C</b> <span className="muted">± {r.tolerance}</span></td>
                        {r.ready ? (
                          <>
                            <td data-label="Display (a)">{r.row.display}</td>
                            <td data-label="Thermocouple (b)">{r.row.reference}</td>
                            <td data-label="a − b">{r.row.difference}</td>
                            <td data-label="Result">{r.row.pass ? <span className="status ready">Pass</span> : <span className="status fail">Fail</span>}</td>
                          </>
                        ) : <td colSpan={4} className="muted">{r.reason}</td>}
                      </tr>
                    );
                  }
                  if (display) {
                    return (
                      <tr key={r.setPointId}>
                        <td className="stack-head"><b>{r.setpoint} °C</b> <span className="muted">± {r.tolerance}</span></td>
                        {r.ready ? (
                          <>
                            <td data-label="Readings">{r.rows.length} (0 to 15 min)</td>
                            <td data-label="Largest deviation">{r.largestDeviation} °C</td>
                            <td data-label="Result">{r.allWithin ? <span className="status ready">Pass</span> : <span className="status fail">Fail: {r.outside} outside tolerance</span>}</td>
                          </>
                        ) : <td colSpan={3} className="muted">{r.reason}</td>}
                      </tr>
                    );
                  }
                  return (
                    <tr key={r.setPointId}>
                      <td className="stack-head"><b>{r.setpoint} °C</b> <span className="muted">± {r.tolerance}</span></td>
                      {r.ready ? (
                        <>
                          <td data-label="Window">{win ? `${time(win.start)} → ${time(win.end)} · ${r.readingCount}` : ''}</td>
                          <td data-label="Max">{r.rounded.max}</td>
                          <td data-label="Min">{r.rounded.min}</td>
                          <td data-label="Average">{r.rounded.mean}</td>
                          <td data-label="Result">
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

      <section className="card report-card">
        <span className="report-icon"><PencilIcon /></span>
        <div className="report-text">
          <div className="strong">Service report</div>
          <div className="muted small">Written from this job; edit it on the page, add photos and tables, then sign and print.</div>
        </div>
        <a className="button big" href={`#/jobs/${job.id}/service-report`}>Service report</a>
      </section>

      {pm && (
        <section className="card report-card">
          <span className="report-icon"><CheckIcon /></span>
          <div className="report-text">
            <div className="strong">PM checklist</div>
            <div className="muted small">{pmSummary(pm)}</div>
          </div>
          <a className="button" href={`#/jobs/${job.id}/${pmStep}`}>Edit PM</a>
          <a className="button primary big" href={api.pmReportUrl(job.id)} target="_blank" rel="noreferrer">Download PM checklist (PDF)</a>
        </section>
      )}

    </>
  );
}

/** "Signed 21 Jul 2026 by Poh Zi Xing · 6 Pass, 1 Fail, 1 NA" */
function pmSummary(pm) {
  const n = (a) => pm.items.filter((x) => x === a).length;
  const counts = `${n('pass')} Pass, ${n('fail')} Fail, ${n('na')} NA`;
  if (!pm.signature) return `Not signed yet · ${counts}`;
  const signed = new Date(pm.signature.signedAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Singapore' });
  return `Signed ${signed} by ${pm.signature.name} · ${counts}`;
}
