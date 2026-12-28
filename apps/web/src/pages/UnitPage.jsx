import { useState } from 'react';
import { api } from '../api.js';
import { useRegister } from '../useRegister.js';
import { jobState, unitStatus, customerHref, typeHref } from '../status.js';
import { formatDate } from '../format.js';
import ErrorBox from '../components/ErrorBox.jsx';
import EquipmentForm, { equipmentToForm } from '../components/EquipmentForm.jsx';
import { PlusIcon, PencilIcon, ArrowRightIcon } from '../components/icons.jsx';

/** One unit (e.g. oven DOK55): details, calibration status, history, and a new job for it. */
export default function UnitPage({ id }) {
  const { data, error, reload } = useRegister();
  const [editing, setEditing] = useState(false);
  if (error) return <ErrorBox message={error} />;
  if (!data) return <p className="muted">Loading…</p>;
  const unit = data.equipment.find((e) => e.id === id);
  if (!unit) return <p className="muted">Equipment not found.</p>;
  const status = unitStatus(unit, data.jobs);
  const profile = data.profiles.find((p) => p.code === unit.profile);
  const test = profile?.tests?.[profile.defaultTest];

  return (
    <>
      <div className="crumbs">
        <a href="#/customers">Customers</a> / <a href={customerHref(unit.customer.name)}>{unit.customer.name}</a> / <a href={typeHref(unit.customer.name, unit.name)}>{unit.name}</a> / {unit.tag}
      </div>
      <div className="page-head">
        <div>
          <h1>{unit.name} {unit.tag}</h1>
          <p className="muted">{[unit.customer.name, unit.manufacturer, unit.serialNo && `S/N ${unit.serialNo}`].filter(Boolean).join(' · ')}</p>
        </div>
        <span className="spacer" />
        {!editing && <button type="button" className="with-icon" onClick={() => setEditing(true)}><PencilIcon /> Edit</button>}
        <a className="button primary with-icon" href={`#/jobs/new?equipment=${unit.id}`}><PlusIcon /> New job for {unit.tag}</a>
      </div>

      {editing && (
        <EquipmentForm
          initial={equipmentToForm(unit)}
          profiles={data.profiles}
          onCancel={() => setEditing(false)}
          onSave={async (body) => { await api.updateEquipment(unit.id, body); await reload(); setEditing(false); }}
        />
      )}

      <div className="two-col">
        <section className="card">
          <h2>Details</h2>
          <dl className="details">
            <dt>Manufacturer</dt><dd>{unit.manufacturer || <span className="muted">Not entered</span>}</dd>
            <dt>Model</dt><dd>{unit.model || <span className="muted">Not entered</span>}</dd>
            <dt>Serial number</dt><dd>{unit.serialNo || <span className="muted">Not entered</span>}</dd>
            <dt>Location</dt><dd>{unit.location || <span className="muted">Not entered</span>}</dd>
            {profile && <><dt>Test</dt><dd>{profile.testName}</dd></>}
            {profile?.pointsFrom === 'equipment'
              ? <><dt>Set points</dt><dd>{unit.setPoints?.length ? `${unit.setPoints.map((p) => p.setpoint).join(', ')} °C · ± ${unit.setPoints[0].tolerance} °C` : 'Not entered (Edit)'}</dd></>
              : test && <><dt>Set points</dt><dd>{test.points.map((p) => `${p.setpoint} ± ${p.tolerance}`).join(', ')} °C</dd></>}
          </dl>
        </section>
        <section className="card">
          <h2>Calibration status</h2>
          <p className="status-line"><span className={`status ${status.key}`}>{status.label}</span>{status.due && <span>Next due <b>{formatDate(status.due)}</b></span>}</p>
          {status.lastJob && <p className="muted small">Last calibrated {formatDate(status.last)}{status.lastJob.reportNo ? ` · Report ${status.lastJob.reportNo}` : ''}</p>}
          {status.openJob && <a className="button with-icon more-button" href={`#/jobs/${status.openJob.id}/${jobState(status.openJob).step}`}>Continue the open job <ArrowRightIcon /></a>}
        </section>
      </div>

      <section className="card">
        <h2>Calibration history</h2>
        {status.jobs.length === 0 ? <p className="muted">No jobs yet for {unit.tag}.</p> : (
          <div className="scroll-x">
            <table className="list plain stack">
              <thead><tr><th>Report No.</th><th>Calibration date</th><th>Next due</th><th>Engineer</th><th>Status</th><th /></tr></thead>
              <tbody>
                {status.jobs.map((job) => {
                  const state = jobState(job);
                  return (
                    <tr key={job.id}>
                      <td className="stack-head"><b>{job.reportNo || '-'}</b></td>
                      <td data-label="Calibration date">{formatDate(job.calibrationDate) || '—'}</td>
                      <td data-label="Next due">{formatDate(job.recalibrationDate) || '—'}</td>
                      <td data-label="Engineer">{job.engineer || '—'}</td>
                      <td data-label="Status"><span className={`status ${state.key === 'done' ? 'calibrated' : state.key === 'signature' ? 'signature' : 'progress'}`}>{state.label}</span></td>
                      <td className="act">
                        <div className="row-actions">
                          <a className="button small" href={`#/jobs/${job.id}/${state.step}`}>Open job</a>
                          <a className="button small" href={api.reportUrl(job.id)} target="_blank" rel="noreferrer">Report</a>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
