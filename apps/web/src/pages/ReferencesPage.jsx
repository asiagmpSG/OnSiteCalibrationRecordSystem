import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { formatDate } from '../format.js';
import ErrorBox from '../components/ErrorBox.jsx';

const EMPTY = {
  code: '', name: '', model: '', serialNo: '', certificateNo: '', calibrationLab: '', dueDate: '',
  importFormat: 'accumac-txt', channel: '', dateFormat: 'MM-DD-YY', methodLabel: '',
};

export default function ReferencesPage() {
  const [references, setReferences] = useState(() => api.last('/references') ?? null);
  const [formats, setFormats] = useState([]);
  const [editing, setEditing] = useState(null); // null = closed, 'new', or a reference id
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    try {
      setReferences(await api.listReferences());
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    reload();
    api.importFormats().then(setFormats).catch((e) => setError(e.message));
  }, [reload]);

  return (
    <>
      <div className="page-head">
        <h1>Reference instruments</h1>
        <button type="button" className="primary" onClick={() => setEditing('new')}>Add instrument</button>
      </div>
      <ErrorBox message={error} />

      {editing === 'new' && (
        <ReferenceForm
          initial={EMPTY}
          formats={formats}
          onCancel={() => setEditing(null)}
          onSave={async (body) => { await api.createReference(body); setEditing(null); await reload(); }}
        />
      )}

      {references?.length === 0 && editing !== 'new' && <p className="muted">No reference instruments yet.</p>}

      {references?.map((ref) => (
        <section className="card" key={ref.id}>
          {editing === ref.id ? (
            <ReferenceForm
              initial={{ ...EMPTY, ...ref }}
              formats={formats}
              onCancel={() => setEditing(null)}
              onSave={async (body) => { await api.updateReference(ref.id, body); setEditing(null); await reload(); }}
            />
          ) : (
            <>
              <div className="setpoint-head">
                <h2>{ref.name}</h2>
                <span className="spacer" />
                <button type="button" onClick={() => setEditing(ref.id)}>Edit</button>
              </div>
              <dl className="details">
                <dt>Serial number</dt><dd>{ref.serialNo}</dd>
                {ref.code && ref.code !== ref.serialNo && <><dt>Code</dt><dd>{ref.code}</dd></>}
                {ref.model && <><dt>Model</dt><dd>{ref.model}</dd></>}
                <dt>Certificate No.</dt><dd>{ref.certificateNo}</dd>
                {ref.calibrationLab && <><dt>Calibrated by</dt><dd>{ref.calibrationLab}</dd></>}
                <dt>Due date</dt><dd>{ref.dueDate ? formatDate(ref.dueDate) : <span className="muted">Not stated on certificate</span>}</dd>
                {ref.methodLabel && <><dt>In method text</dt><dd>{ref.methodLabel}</dd></>}
                <dt>Data from</dt><dd>{formats.find((f) => f.code === ref.importFormat)?.label ?? ref.importFormat}</dd>
                {ref.importFormat === 'testo440-csv' && <><dt>Channel</dt><dd>{ref.channel || 'first °C channel'} · dates {ref.dateFormat === 'DD-MM-YY' ? 'day first' : 'month first'}</dd></>}
              </dl>
              <CertificateImages reference={ref} onChanged={reload} />
            </>
          )}
        </section>
      ))}
    </>
  );
}

function ReferenceForm({ initial, formats, onSave, onCancel }) {
  const [form, setForm] = useState(initial);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await onSave({
        code: form.code, name: form.name, model: form.model, serialNo: form.serialNo, certificateNo: form.certificateNo,
        calibrationLab: form.calibrationLab, dueDate: form.dueDate, importFormat: form.importFormat,
        channel: form.channel, dateFormat: form.dateFormat, methodLabel: form.methodLabel,
      });
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <div className="grid-2">
        <label>Name (as printed on the report) *<input value={form.name} onChange={set('name')} required /></label>
        <label>Model<input value={form.model} onChange={set('model')} /></label>
        <label>Code in the reference list<input value={form.code ?? ''} onChange={set('code')} placeholder="Empty = serial number" /></label>
        <label>Serial number *<input value={form.serialNo} onChange={set('serialNo')} required /></label>
        <label>Certificate No. *<input value={form.certificateNo} onChange={set('certificateNo')} required /></label>
        <label>Calibrated by (laboratory)<input value={form.calibrationLab} onChange={set('calibrationLab')} /></label>
        <label>Recalibration / due date<input type="date" value={form.dueDate ?? ''} onChange={set('dueDate')} /></label>
        <label>Named in the method text as<input value={form.methodLabel} onChange={set('methodLabel')} placeholder="e.g. Reference RTD, thermocouple sensor" /></label>
        <label>Readings come from
          <select value={form.importFormat} onChange={set('importFormat')} required>
            {!form.importFormat && <option value="">Choose…</option>}
            {formats.map((f) => <option key={f.code} value={f.code}>{f.label}</option>)}
          </select>
        </label>
        {form.importFormat === 'testo440-csv' && (
          <>
            <label>Channel to use<input value={form.channel} onChange={set('channel')} placeholder="e.g. °C TC [498] (empty = first °C channel)" /></label>
            <label>Date order in the file
              <select value={form.dateFormat} onChange={set('dateFormat')}>
                <option value="MM-DD-YY">Month first (12-04-26 = 4 Dec, 04/10/2026 = 10 Apr)</option>
                <option value="DD-MM-YY">Day first (04-12-26 = 4 Dec, 10/04/2026 = 10 Apr)</option>
              </select>
            </label>
          </>
        )}
      </div>
      <ErrorBox message={error} />
      <div className="actions">
        <button type="submit" className="primary" disabled={saving}>Save</button>
        <button type="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

function CertificateImages({ reference, onChanged }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function upload(files) {
    setBusy(true);
    setError('');
    try {
      for (const file of files) await api.uploadCertificateImage(reference.id, file);
      await onChanged();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(image) {
    if (!window.confirm(`Remove ${image.originalName} from this instrument's certificate pages?`)) return;
    try {
      await api.removeCertificateImage(reference.id, image.storedName);
      await onChanged();
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <div className="setpoint-section">
      <h4>Calibration certificate pages <span className="muted">(printed in this order in the report)</span></h4>
      <div className="thumbs">
        {reference.certificateImages.map((image, i) => (
          <figure key={image.storedName} className="thumb">
            <a href={api.certificateImageUrl(reference.id, image.storedName)} target="_blank" rel="noreferrer">
              <img src={api.certificateImageUrl(reference.id, image.storedName)} alt={image.originalName} loading="lazy" />
            </a>
            <figcaption>
              Page {i + 1}<br /><span className="muted small">{image.originalName}</span><br />
              <button type="button" className="danger small" onClick={() => remove(image)}>Remove</button>
            </figcaption>
          </figure>
        ))}
        {reference.certificateImages.length === 0 && <p className="muted">No pages uploaded.</p>}
      </div>
      <label className="upload">
        {busy ? 'Uploading…' : 'Add pages (JPEG or PNG)'}
        <input type="file" accept="image/jpeg,image/png" multiple disabled={busy} onChange={(e) => { upload([...e.target.files]); e.target.value = ''; }} />
      </label>
      <ErrorBox message={error} />
    </div>
  );
}
