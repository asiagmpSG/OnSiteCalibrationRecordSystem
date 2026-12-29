import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { formatDate } from '../format.js';
import ErrorBox from '../components/ErrorBox.jsx';
import { PlusIcon, SearchIcon, ChevronIcon } from '../components/icons.jsx';
import { jobState } from '../status.js';

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'progress', label: 'In progress' },
  { key: 'signature', label: 'Waiting for signature' },
  { key: 'done', label: 'Signed' },
];
const STATUS_CLASS = { progress: 'progress', signature: 'signature', done: 'calibrated' };
// Shorter filter names on phones
const SHORT = { all: 'All', progress: 'In progress', signature: 'To sign', done: 'Signed' };

export default function JobsPage() {
  const [jobs, setJobs] = useState(() => api.last('/jobs') ?? null); // last list at once, then refreshed
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');

  useEffect(() => {
    api.listJobs().then(setJobs).catch((e) => setError(e.message));
  }, []);

  const rows = (jobs ?? []).map((job) => ({ job, state: jobState(job) }));
  const count = (key) => rows.filter((r) => key === 'all' || r.state.key === key).length;
  const term = search.trim().toLowerCase();
  const shown = rows.filter(({ job, state }) =>
    (filter === 'all' || state.key === filter)
    && (!term || [job.equipment.name, job.equipment.tag, job.reportNo, job.jobNo, job.customer].some((v) => String(v ?? '').toLowerCase().includes(term))));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Jobs</h1>
          <p className="muted">Calibration jobs and their reports</p>
        </div>
        <span className="spacer" />
        <label className="search">
          <SearchIcon />
          <input aria-label="Search jobs" placeholder="Search equipment or report no." value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <a className="button primary with-icon" href="#/jobs/new"><PlusIcon /> New job</a>
      </div>

      <div className="chips" role="tablist" aria-label="Filter jobs">
        {FILTERS.map((f) => (
          <button key={f.key} type="button" role="tab" aria-selected={filter === f.key} className={`chip ${filter === f.key ? 'on' : ''}`} onClick={() => setFilter(f.key)}>
            <span className="desktop-only">{f.label} · {count(f.key)}</span><span className="mobile-only">{SHORT[f.key]}</span>
          </button>
        ))}
      </div>

      <ErrorBox message={error} />
      {jobs === null && !error && <p className="muted">Loading…</p>}
      {jobs?.length === 0 && <p className="muted">No jobs yet. Click "New job" to start.</p>}
      {jobs?.length > 0 && (
        <div className="job-list mobile-only">
          {shown.map(({ job, state }) => (
            <a key={job.id} className="job-row" href={`#/jobs/${job.id}/${state.step}`}>
              <div className="grow">
                <b>{job.equipment.name}{job.equipment.tag ? ` ${job.equipment.tag}` : ''}</b>
                <span className={`dot-status ${state.key}`}>{state.label}</span>
              </div>
              <ChevronIcon />
            </a>
          ))}
          {shown.length === 0 && <p className="muted">No jobs match.</p>}
        </div>
      )}
      {jobs?.length > 0 && (
        <div className="card flush scroll-x desktop-only">
          <table className="list jobs">
            <thead>
              <tr><th>Equipment</th><th>Report No.</th><th>Customer</th><th>Calibration date</th><th>Progress</th><th>Status</th></tr>
            </thead>
            <tbody>
              {shown.map(({ job, state }) => (
                <tr key={job.id} className="clickable" onClick={() => { window.location.hash = `#/jobs/${job.id}/${state.step}`; }}>
                  <td>
                    <a href={`#/jobs/${job.id}/${state.step}`} className="strong" onClick={(e) => e.stopPropagation()}>
                      {job.equipment.name}{job.equipment.tag ? ` ${job.equipment.tag}` : ''}
                    </a>
                    <div className="muted small">
                      {[job.equipment.manufacturer, job.equipment.serialNo].filter(Boolean).join(' · ') || 'Manufacturer not entered'}
                    </div>
                  </td>
                  <td>{job.reportNo || <span className="muted">-</span>}</td>
                  <td>{job.customer}</td>
                  <td>{formatDate(job.calibrationDate)}</td>
                  <td>
                    <div className="progress" aria-label={`Step ${state.step} of 4`}>
                      {state.segments.map((seg, i) => <span key={i} className={seg} />)}
                    </div>
                  </td>
                  <td><span className={`status ${STATUS_CLASS[state.key]}`}>{state.label}</span></td>
                </tr>
              ))}
              {shown.length === 0 && <tr><td colSpan={6} className="muted">No jobs match.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
