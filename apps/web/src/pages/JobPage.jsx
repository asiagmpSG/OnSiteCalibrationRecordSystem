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
import PmStep from '../components/PmStep.jsx';
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon, FileIcon } from '../components/icons.jsx';

const LABELS = { details: 'Details', pm: 'PM check', setpoints: 'Set points', readings: 'Readings', report: 'Report' };

/**
 * One job, in steps: Details → (PM check, for equipment with a PM checklist) → Set points → Readings → Report.
 * The step number is part of the address (#/jobs/<id>/<step>), so refreshing keeps it;
 * #/jobs/<id>/report always opens the Report step. jobId null = new job: only Details until it is created.
 * With a PM check, set points, readings and report open once the PM checklist is signed (user decision);
 * jobs that already have set points are not locked.
 */
export default function JobPage({ jobId, step: stepParam, presetEquipmentId = null }) {
  // A job opened before shows at once; fresh data replaces it when it arrives.
  const [job, setJob] = useState(() => (jobId ? api.last(`/jobs/${jobId}`) ?? null : null));
  const [pm, setPm] = useState(() => (jobId ? api.last(`/jobs/${jobId}/pm`) ?? null : null));
  const [references, setReferences] = useState(() => api.last('/references') ?? []);
  const [equipment, setEquipment] = useState(() => api.last('/equipment') ?? null);
  const [employees, setEmployees] = useState(() => api.last('/employees') ?? []);
  const [profiles, setProfiles] = useState(() => api.last('/profiles') ?? []);
  const [results, setResults] = useState(() => (jobId ? api.last(`/jobs/${jobId}/results`)?.setPoints ?? null : null));
  const [reportText, setReportText] = useState(() => (jobId ? api.last(`/jobs/${jobId}/report-text`) ?? null : null));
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

  const profile = profiles.find((p) => p.code === (job?.profile ?? 'msd-drying-oven'));
  const hasPm = Boolean(profile?.pm);
  const KEYS = ['details', ...(hasPm ? ['pm'] : []), 'setpoints', 'readings', 'report'];
  const STEPS = KEYS.map((k) => LABELS[k]);
  const numberOf = (key) => KEYS.indexOf(key) + 1;
  const wanted = stepParam === 'report' ? KEYS.length : stepParam ?? 1;
  const step = jobId ? Math.min(Math.max(wanted, 1), KEYS.length) : 1;
  const key = KEYS[step - 1];
  const go = (n) => { window.location.hash = `#/jobs/${jobId}/${n}`; };
  const goTo = (k) => go(numberOf(k));

  // Whether the PM checklist is signed (decides if the later steps are open).
  useEffect(() => {
    if (jobId && hasPm) api.getPm(jobId).then(setPm).catch((e) => setError(e.message));
  }, [jobId, hasPm]);

  // Moving to another step: the page stays as it is and the job's data is refreshed quietly
  // in the background (no "Loading…"), so the report step shows the latest readings.
  const [shownStep, setShownStep] = useState(stepParam);
  useEffect(() => {
    if (stepParam === shownStep) return;
    setShownStep(stepParam);
    reloadJob();
    if (jobId && hasPm) api.getPm(jobId).then(setPm).catch(() => {});
  }, [stepParam]); // eslint-disable-line react-hooks/exhaustive-deps
  // Set points stay shut until the PM is signed. Jobs that already had set points before the PM
  // check existed (or before it was unsigned) keep working; their PM step still shows as not done.
  const pmBlocks = hasPm && !pm?.signature && !(job?.setPoints?.length > 0);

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
      window.location.hash = `#/jobs/${created.id}/2`; // PM check, or Set points
    }
  }

  if ((jobId && !job) || (jobId && profiles.length === 0)) return error ? <ErrorBox message={error} /> : <p className="muted">Loading…</p>;

  // Recording tests (ovens): hours per set point. Display tests (water baths): 15 min at 5-min readings.
  // Single tests (furnaces): one reading pair per set point after stabilising.
  const recording = profile?.method === 'recording';
  const single = profile?.method === 'single';
  const hours = job?.recordingHours ?? (profile?.recording ? profile.recording.durationSeconds / 3600 : 3);
  const perSetPoint = recording ? `${hours} h per set point`
    : single ? `one reading pair per set point, after at least ${profile.stabiliseMinutes ?? 30} min stabilisation`
      : '15 min per set point, every 5 min';
  const doneBy = {
    details: Boolean(job),
    pm: Boolean(pm?.signature),
    setpoints: Boolean(job?.setPoints.length),
    readings: Boolean(results?.length) && results.every((r) => r.ready),
    report: false,
  };
  const done = Object.fromEntries(KEYS.map((k, i) => [i + 1, doneBy[k]]));
  // Steps after the PM check stay shut until it is signed.
  const shut = (n) => pmBlocks && n > numberOf('pm');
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
              disabled={!jobId || shut(n)}
              title={shut(n) ? 'Sign the PM check first' : undefined}
              onClick={() => go(n)}
            >
              <span className="step-no">{done[n] && n !== step ? <CheckIcon /> : n}</span>
              {label}
            </button>
          );
        })}
      </nav>

      <div className="stepper-mini">
        <div className="small"><span className="muted">Step {step} of {STEPS.length} ·</span> <b>{STEPS[step - 1]}</b></div>
        <div className="bars">
          {STEPS.map((label, i) => (
            <button key={label} type="button" aria-label={`Step ${i + 1}: ${label}`} className={i + 1 <= step || done[i + 1] ? 'on' : ''} disabled={!jobId || shut(i + 1)} onClick={() => go(i + 1)} />
          ))}
        </div>
      </div>

      <ErrorBox message={error} />

      {pmBlocks && key !== 'details' && key !== 'pm' && (
        <div className="check-box">The PM check isn't signed yet. <a href={`#/jobs/${jobId}/${numberOf('pm')}`}>Go to the PM check</a> and sign it first.</div>
      )}

      {key === 'details' && equipment !== null && (
        <JobForm job={job} equipment={equipment} employees={employees} presetEquipmentId={presetEquipmentId} onSave={saveDetails} />
      )}

      {key === 'pm' && (
        <>
          <PmStep job={job} initial={pm} onChange={setPm} />
          <StepNav
            onBack={() => goTo('details')}
            onNext={() => goTo('setpoints')}
            nextLabel="Next: Set points"
            nextDisabled={pmBlocks}
            middle={pmBlocks ? <button type="button" className="sr-signbtn mobile-only pm-signbar" onClick={() => window.dispatchEvent(new Event('agmp:sign-pm'))}>Sign PM</button> : null}
          />
        </>
      )}

      {key === 'setpoints' && profile && !pmBlocks && (
        <>
          <SetPointsStep job={job} references={references} profile={profile} onSaveJob={saveJob} onChanged={reloadJob} />
          <StepNav onBack={() => go(step - 1)} onNext={() => goTo('readings')} nextDisabled={!doneBy.setpoints} />
        </>
      )}

      {key === 'readings' && profile && !pmBlocks && (
        <>
          {job.setPoints.length === 0 ? (
            <p className="muted">No set points yet. Add them in step {numberOf('setpoints')}.</p>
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
            onBack={() => goTo('setpoints')}
            onNext={!single && spIndex >= 0 && spIndex < job.setPoints.length - 1 ? () => setActiveSp(job.setPoints[spIndex + 1].id) : () => goTo('report')}
            nextLabel={!single && spIndex >= 0 && spIndex < job.setPoints.length - 1 ? `Next: ${job.setPoints[spIndex + 1].setpoint} °C` : single ? 'Next: Report' : 'Next'}
          />
        </>
      )}

      {key === 'report' && !pmBlocks && (
        <>
          <ReportStep job={job} results={results} reportText={reportText} pm={hasPm ? pm : null} pmStep={numberOf('pm')} />
          <StepNav onBack={() => goTo('readings')} />
        </>
      )}
    </>
  );
}

function StepNav({ onBack, onNext, nextLabel = 'Next', nextDisabled = false, middle = null }) {
  return (
    <div className="step-nav">
      {onBack && <button type="button" onClick={onBack}><ArrowLeftIcon /> Back</button>}
      <span className="spacer" />
      {middle}
      {onNext && <button type="button" className="primary" onClick={onNext} disabled={nextDisabled}>{nextLabel} <ArrowRightIcon /></button>}
    </div>
  );
}
