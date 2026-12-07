import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { formatDate } from '../format.js';
import ErrorBox from '../components/ErrorBox.jsx';

export default function JobsPage() {
  const [jobs, setJobs] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.listJobs().then(setJobs).catch((e) => setError(e.message));
  }, []);

  return (
    <>
      <div className="page-head">
        <h1>Jobs</h1>
        <a className="button primary" href="#/jobs/new">New job</a>
      </div>
      <ErrorBox message={error} />
      {jobs === null && !error && <p className="muted">Loading…</p>}
      {jobs?.length === 0 && <p className="muted">No jobs yet. Click "New job" to start.</p>}
      {jobs?.length > 0 && (
        <table className="list">
          <thead>
            <tr><th>Report No.</th><th>Job No.</th><th>Customer</th><th>Equipment</th><th>Calibration date</th><th></th></tr>
          </thead>
          <tbody>
            {jobs.map((job) => (
              <tr key={job.id} onClick={() => { window.location.hash = `#/jobs/${job.id}`; }} className="clickable">
                <td>{job.reportNo || <span className="muted">-</span>}</td>
                <td>{job.jobNo}</td>
                <td>{job.customer}</td>
                <td>{job.equipment.name}{job.equipment.tag ? ` (${job.equipment.tag})` : ''}</td>
                <td>{formatDate(job.calibrationDate)}</td>
                <td><a href={api.reportUrl(job.id)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>Report</a></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
