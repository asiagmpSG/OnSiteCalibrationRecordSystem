import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { jobToBody } from '../jobBody.js';
import ErrorBox from '../components/ErrorBox.jsx';
import JobForm from '../components/JobForm.jsx';
import SetPointsStep from '../components/SetPointsStep.jsx';
import SetPointCard from '../components/SetPointCard.jsx';
import BathReadingsCard from '../components/BathReadingsCard.jsx';
import FurnaceReadingsCard from '../components/FurnaceReadingsCard.jsx';
import ReportStep from '../components/ReportStep.jsx';
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon, FileIcon } from '../components/icons.jsx';

const STEPS = ['Details', 'Set points', 'Readings', 'Report'];

/**
 * One job, in four steps: 1 Details → 2 Set points → 3 Readings → 4 Report.
 * The step is part of the address (#/jobs/<id>/<step>), so refreshing keeps it.
 * jobId null = new job: only step 1 until it is created.
 */
export default function JobPage({ jobId, step: stepParam, presetEquipmentId = null }) {
  const step = jobId ? Math.min(Math.max(stepParam ?? 1, 1), STEPS.length) : 1;
  const [job, setJob] = useState(null);
  const [references, setReferences] = useState([]);
  const [equipment, setEquipment] = useState(null);
  const [employees, setEmployees] = useState([]);
  const [profiles, setProfiles] = useState([]);
  const [results, setResults] = useState(null);
  const [reportText, setReportText] = useState(null);
  const [activeSp, setActiveSp] = useState(null);
  const [error, setError] = useState('');

  const reloadJob = useCallback(async () => {
    if (!jobId) return;
    try {
      const [j, r, t] = await Promise.all([api.getJob(jobId), api.getJobResults(jobId), api.reportText(jobId)]);
      setJob(j);
      setResults(r.setPoints);
      setReportText(t);
    } catch (e) {
      setError(e.message);
    }
  }, [jobId]);

  useEffect(() => {
    reloadJob();
    api.listReferences().then(setReferences).catch((e) => setError(e.message));
    api.listEquipment().then(setEquipment).catch((e) => setError(e.message));
    api.listEmployees().then(setEmployees).catch((e) => setError(e.message));
    api.profiles().then(setProfiles).catch((e) => setError(e.message));
  }, [reloadJob]);

  const go = (n) => { window.location.hash = `#/jobs/${jobId}/${n}`; };

  /** Save only the given fields; everything else on the job is sent unchanged. */
  async function saveJob(changes) {
    const saved = await api.updateJob(jobId, jobToBody(job, changes));
    setJob(saved);
    await reloadJob();
  }

  async function saveDetails(details) {
    if (jobId) {
      await saveJob(details);
      go(2);
    } else {
      const created = await api.createJob(details);
      window.location.hash = `#/jobs/${created.id}/2`;
    }
  }

  if (jobId && !job) return error ? <ErrorBox message={error} /> : <p className="muted">Loading…</p>;

  const profile = profiles.find((p) => p.code === (job?.profile ?? 'msd-drying-oven'));
  // Recording tests (ovens): hours per set point. Display tests (water baths): 15 min at 5-min readings.
  // Single tests (furnaces): one reading pair per set point after stabilising.
  const recording = profile?.method === 'recording';
  const single = profile?.method === 'single';
  const hours = job?.recordingHours ?? (profile?.recording ? profile.recording.durationSeconds / 3600 : 3);
  const perSetPoint = recording ? `${hours} h per set point`
    : single ? `one reading pair per set point, after at least ${profile.stabiliseMinutes ?? 30} min stabilisation`
      : '15 min per set point, every 5 min';
  const done = {
    1: Boolean(job),
    2: Boolean(job?.setPoints.length),
    3: Boolean(results?.length) && results.every((r) => r.ready),
    4: false,
  };
  const sp = job?.setPoints.find((s) => s.id === activeSp) ?? job?.setPoints[0];
  const spIndex = job ? job.setPoints.indexOf(sp) : -1;

  return (
    <>
      <div className="crumbs"><a href="#/">Jobs</a> / {job ? `${job.equipment.name}${job.equipment.tag ? ` ${job.equipment.tag}` : ''}` : 'New job'}</div>
      <div className="page-head">
        <div>
          <h1>{job ? `${job.equipment.name}${job.equipment.tag ? ` ${job.equipment.tag}` : ''}` : 'New job'}</h1>
          {job && (
            <p className="muted">
              {[job.reportNo && `Report ${job.reportNo}`, job.jobNo && `Job ${job.jobNo}`, job.customer?.name, perSetPoint].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>
        <span className="spacer" />
        {job && (
          <a className="button with-icon" href={api.reportUrl(job.id)} target="_blank" rel="noreferrer"><FileIcon /> Preview report</a>
        )}
      </div>

      <nav className="stepper">
        {STEPS.map((label, i) => {
          const n = i + 1;
          return (
            <button
              key={label}
              type="button"
              className={`step ${n === step ? 'current' : ''} ${done[n] ? 'done' : ''}`}
              disabled={!jobId}
              onClick={() => go(n)}
            >
              <span className="step-no">{done[n] && n !== step ? <CheckIcon /> : n}</span>
              {label}
            </button>
          );
        })}
      </nav>

      <div className="stepper-mini">
        <div className="small"><span className="muted">Step {step} of 4 ·</span> <b>{STEPS[step - 1]}</b></div>
        <div className="bars">
          {STEPS.map((label, i) => (
            <button key={label} type="button" aria-label={`Step ${i + 1}: ${label}`} className={i + 1 <= step || done[i + 1] ? 'on' : ''} disabled={!jobId} onClick={() => go(i + 1)} />
          ))}
        </div>
      </div>

      <ErrorBox message={error} />

      {step === 1 && equipment !== null && (
        <JobForm job={job} equipment={equipment} employees={employees} presetEquipmentId={presetEquipmentId} onSave={saveDetails} />
      )}

      {step === 2 && profile && (
        <>
          <SetPointsStep job={job} references={references} profile={profile} onSaveJob={saveJob} onChanged={reloadJob} />
          <StepNav onBack={() => go(1)} onNext={() => go(3)} nextDisabled={!done[2]} />
        </>
      )}

      {step === 3 && profile && (
        <>
          {job.setPoints.length === 0 ? (
            <p className="muted">No set points yet. Add them in step 2.</p>
          ) : single ? (
            <FurnaceReadingsCard key={job.setPoints.map((s) => `${s.id}${s.referenceId}`).join()} job={job} references={references} onChanged={reloadJob} />
          ) : (
            <>
              <div className="sp-tabs">
                {job.setPoints.map((s) => {
                  const ready = results?.find((r) => r.setPointId === s.id)?.ready;
                  return (
                    <button key={s.id} type="button" className={`sp-tab ${s === sp ? 'on' : ''}`} onClick={() => setActiveSp(s.id)}>
                      {ready && <CheckIcon />} {s.setpoint} °C
                    </button>
                  );
                })}
              </div>
              {recording ? (
                <SetPointCard
                  key={sp.id}
                  jobId={job.id}
                  setPoint={sp}
                  references={references}
                  hours={hours}
                  intervalSeconds={profile.recording.intervalSeconds}
                  onChanged={reloadJob}
                />
              ) : (
                <BathReadingsCard key={sp.id} jobId={job.id} setPoint={sp} references={references} profile={profile} onChanged={reloadJob} />
              )}
            </>
          )}
          <StepNav
            onBack={() => go(2)}
            onNext={!single && spIndex >= 0 && spIndex < job.setPoints.length - 1 ? () => setActiveSp(job.setPoints[spIndex + 1].id) : () => go(4)}
            nextLabel={!single && spIndex >= 0 && spIndex < job.setPoints.length - 1 ? `Next: ${job.setPoints[spIndex + 1].setpoint} °C` : single ? 'Next: Report' : 'Next'}
          />
        </>
      )}

      {step === 4 && (
        <>
          <ReportStep job={job} results={results} reportText={reportText} />
          <StepNav onBack={() => go(3)} />
        </>
      )}
    </>
  );
}

function StepNav({ onBack, onNext, nextLabel = 'Next', nextDisabled = false }) {
  return (
    <div className="step-nav">
      {onBack && <button type="button" onClick={onBack}><ArrowLeftIcon /> Back</button>}
      <span className="spacer" />
      {onNext && <button type="button" className="primary" onClick={onNext} disabled={nextDisabled}>{nextLabel} <ArrowRightIcon /></button>}
    </div>
  );
}
