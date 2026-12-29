import { useEffect, useRef, useState } from 'react';
import { pmParameterStatus } from '@agmp/calc-engine';
import { api } from '../api.js';
import ErrorBox from './ErrorBox.jsx';
import { CheckIcon, FileIcon, ChevronDownIcon } from './icons.jsx';

const ANSWERS = [['pass', 'Pass'], ['fail', 'Fail'], ['na', 'NA']];
const SAVE_DELAY = 800;

/**
 * PM (preventive maintenance) check, done before calibration (user request, 28 Dec 2026).
 * The checklist comes from the equipment type (Asia GMP PM form). Saves by itself; the engineer
 * signs with their password once every item is answered. Set points open after signing.
 * onChange(pm) tells the job page whether the PM is signed.
 */
export default function PmStep({ job, initial = null, onChange }) {
  // Show what the job page already has straight away; fresh data replaces it when it arrives.
  const [pm, setPm] = useState(initial);
  const [me, setMe] = useState(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [signing, setSigning] = useState(false);
  const [password, setPassword] = useState('');
  const [showMore, setShowMore] = useState(false);
  const timer = useRef(null);
  const signRef = useRef(null);
  const latest = useRef(null);

  useEffect(() => {
    api.me().then(setMe).catch(() => {});
    if (initial) latest.current = initial;
    api.getPm(job.id).then((p) => { if (!timer.current) { setPm(p); latest.current = p; onChange?.(p); } }).catch((e) => setError(e.message));
    return () => { if (timer.current) { clearTimeout(timer.current); save(); } };
  }, [job.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    clearTimeout(timer.current);
    timer.current = null;
    const p = latest.current;
    if (!p) return;
    setStatus('Saving…');
    try {
      const saved = await api.savePm(job.id, { fields: p.fields, date: p.date, frequency: p.frequency, items: p.items, parameters: p.parameters, remarks: p.remarks });
      // Keep what is on screen (the engineer may have typed on); take the server's checks.
      setPm((now) => ({ ...now, missing: saved.missing, status: saved.status, draft: false }));
      onChange?.(saved);
      setStatus('Saved');
      setError('');
    } catch (e) {
      setStatus('Not saved');
      setError(e.message);
    }
  }

  function change(patch) {
    if (pm.signature) return;
    const next = { ...pm, ...patch };
    setPm(next);
    latest.current = next;
    setStatus('Unsaved changes');
    clearTimeout(timer.current);
    timer.current = setTimeout(save, SAVE_DELAY);
  }
  const setItem = (i, a) => change({ items: pm.items.map((x, j) => (j === i ? a : x)) });
  const setField = (key, value) => change({ fields: { ...pm.fields, [key]: value } });
  const setParam = (key, patch) => change({ parameters: { ...pm.parameters, [key]: { ...pm.parameters[key], ...patch } } });

  // "Sign PM" in the phone's bottom bar: go to the signature box and open it.
  useEffect(() => {
    const open = () => {
      signRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setSigning(true);
    };
    window.addEventListener('agmp:sign-pm', open);
    return () => window.removeEventListener('agmp:sign-pm', open);
  }, []);

  async function sign(e) {
    e.preventDefault();
    if (timer.current) await save();
    try {
      const p = await api.signPm(job.id, password);
      setPm(p); latest.current = p; onChange?.(p);
      setSigning(false); setPassword(''); setError('');
    } catch (err) {
      setError(err.message);
    }
  }
  async function unsign() {
    try {
      const p = await api.unsignPm(job.id);
      setPm(p); latest.current = p; onChange?.(p); setError('');
    } catch (err) {
      setError(err.message);
    }
  }

  if (!pm) return error ? <ErrorBox message={error} /> : <p className="muted">Loading…</p>;

  const c = pm.checklist;
  const signed = Boolean(pm.signature);
  const isEngineer = me?.employeeId && me.employeeId === pm.engineerId;
  const unanswered = pm.items.filter((a) => !a).length;
  const failed = pm.items.map((a, i) => (a === 'fail' ? i + 1 : null)).filter(Boolean);
  // Missing things, worked out on screen as the engineer types (the server checks again on signing).
  const missing = [
    unanswered ? `${unanswered} item${unanswered > 1 ? 's' : ''} still to answer.` : null,
    failed.length && !pm.remarks.trim() ? `Item${failed.length > 1 ? 's' : ''} ${failed.join(', ')} failed: say what was found in Remarks.` : null,
    c.askDate && !pm.date ? 'Fill in the PM date.' : null,
    c.frequencies && !pm.frequency ? 'Choose the PM frequency.' : null,
    ...c.parameters.filter((p) => pmParameterStatus(pm.parameters[p.key]) === '').map((p) => `${p.label}: fill in set point, measured and tolerance, or mark it NA.`),
  ].filter(Boolean);
  const eq = pm.equipment;

  return (
    <div className={`pm${signed ? ' signed' : ''}`}>
      <ErrorBox message={error} />
      <section className="card">
        <div className="card-head"><h2>{c.title}</h2><span className="spacer" /><span className="muted small">{signed ? 'Signed: remove the signature to change it' : status}</span></div>
        <div className={`pm-eq${showMore ? ' show-more' : ''}`}>
          <div><span className="muted small">Customer</span><b>{pm.customer.name || '–'}</b></div>
          <div className="pm-secondary"><span className="muted small">Address</span><b>{pm.customer.address || '–'}</b></div>
          <div><span className="muted small">Manufacturer / Model</span><b>{[eq.manufacturer, eq.model].filter(Boolean).join(' · ') || '–'}</b></div>
          <div><span className="muted small">Serial number</span><b>{eq.serialNo || '–'}</b></div>
          <div><span className="muted small">Equipment ID</span><b>{eq.tag || '–'}</b></div>
          <div className="pm-secondary"><span className="muted small">Equipment</span><b>{eq.name || '–'}</b></div>
        </div>
        <button type="button" className="more-toggle mobile-only" aria-expanded={showMore} onClick={() => setShowMore(!showMore)}>
          <span>{showMore ? 'Fewer details' : 'More details'} {!showMore && <span className="muted">address, equipment</span>}</span>
          <ChevronDownIcon />
        </button>
        {(c.fields.length > 0 || c.askDate || c.frequencies) && (
          <div className="pm-row">
            {c.fields.map((f) => (
              <label key={f.key} className="field">
                <span>{f.label}</span>
                <input value={pm.fields[f.key] ?? ''} disabled={signed} onChange={(e) => setField(f.key, e.target.value)} />
              </label>
            ))}
            {c.askDate && (
              <label className="field">
                <span>PM date</span>
                <input type="date" value={pm.date} disabled={signed} onChange={(e) => change({ date: e.target.value })} />
              </label>
            )}
            {c.frequencies && (
              <div className="field">
                <span>PM frequency</span>
                <div className="pm-chips">
                  {c.frequencies.map((f) => (
                    <button key={f} type="button" className={`pm-chip${pm.frequency === f ? ' on' : ''}`} disabled={signed} onClick={() => change({ frequency: f })}>{f}</button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-head">
          <h2>Checklist</h2><span className="spacer" />
          {!signed && unanswered > 0 && (
            <button type="button" className="small" onClick={() => change({ items: pm.items.map((a) => a ?? 'pass') })}>Mark the rest Pass</button>
          )}
        </div>
        <ol className="pm-items">
          {c.items.map((text, i) => (
            <li key={text}>
              <span className="pm-no">{i + 1}</span>
              <span className="pm-text">{text}</span>
              <span className="pm-seg">
                {ANSWERS.map(([a, label]) => (
                  <button key={a} type="button" className={`pm-ans ${a}${pm.items[i] === a ? ' on' : ''}`} disabled={signed} onClick={() => setItem(i, pm.items[i] === a ? null : a)}>{label}</button>
                ))}
              </span>
            </li>
          ))}
        </ol>
      </section>

      {c.parameters.length > 0 && (
      <section className="card">
        <h2>Temperature / humidity check</h2>
        <div className="pm-params">
          <span className="muted small">Parameter</span><span className="muted small">Set point</span><span className="muted small">Measured</span><span className="muted small">Tolerance ±</span><span className="muted small">Status</span>
          {c.parameters.map((p) => {
            const v = pm.parameters[p.key];
            const st = pmParameterStatus(v);
            return (
              <div key={p.key} className="pm-param">
                <span className="pm-plabel">{p.label}
                  <label className="pm-na"><input type="checkbox" checked={v.na} disabled={signed} onChange={(e) => setParam(p.key, e.target.checked ? { na: true, setPoint: '', measured: '', tolerance: '' } : { na: false })} /> NA</label>
                </span>
                {['setPoint', 'measured', 'tolerance'].map((k) => (
                  <input key={k} inputMode="decimal" aria-label={`${p.label} ${k}`} value={v.na ? '' : v[k]} placeholder={v.na ? 'NA' : { setPoint: 'Set point', measured: 'Measured', tolerance: '± Tolerance' }[k]} disabled={signed || v.na} onChange={(e) => setParam(p.key, { [k]: e.target.value.trim() })} />
                ))}
                <b className={`pm-status ${st.toLowerCase()}`}>{st || '–'}</b>
              </div>
            );
          })}
        </div>
      </section>
      )}

      <section className="card">
        <h2>Remarks</h2>
        <textarea rows={3} value={pm.remarks} disabled={signed} onChange={(e) => change({ remarks: e.target.value })} placeholder={failed.length ? 'What was found, and what was done' : ''} />
      </section>

      <section className="card pm-sign" ref={signRef}>
        <div>
          <span className="muted small">Service by</span>
          <b>{signed ? pm.signature.name : pm.engineer || 'No engineer chosen in step 1'}</b>
          {signed && <span className="muted small"><CheckIcon /> Signed</span>}
        </div>
        <span className="spacer" />
        {signed ? (
          <>
            <a className="button with-icon" href={api.pmReportUrl(job.id)} target="_blank" rel="noreferrer"><FileIcon /> PM checklist (PDF)</a>
            <button type="button" onClick={unsign}>Remove signature</button>
          </>
        ) : signing && isEngineer && missing.length === 0 ? (
          <form className="sign-form" onSubmit={sign}>
            <input type="password" autoFocus placeholder="Your password" value={password} onChange={(e) => setPassword(e.target.value)} aria-label="Password to sign" />
            <button type="submit" className="primary small">Sign</button>
            <button type="button" className="small" onClick={() => { setSigning(false); setPassword(''); }}>Cancel</button>
          </form>
        ) : isEngineer ? (
          <button type="button" className="sr-signbtn" disabled={missing.length > 0} title={missing.length ? 'See "Before signing" below' : undefined} onClick={() => setSigning(true)}>Sign PM (password)</button>
        ) : (
          <span className="muted small">Waiting for {pm.engineer || 'the engineer'} to sign</span>
        )}
      </section>
      {!signed && missing.length > 0 && (
        <div className="check-box"><b>Before signing</b><ul>{missing.map((m) => <li key={m}>{m}</li>)}</ul></div>
      )}
    </div>
  );
}
