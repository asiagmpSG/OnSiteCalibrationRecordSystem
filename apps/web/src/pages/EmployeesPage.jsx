import { useEffect, useState } from 'react';
import { api } from '../api.js';
import ErrorBox from '../components/ErrorBox.jsx';
import { PlusIcon, UploadIcon } from '../components/icons.jsx';

/**
 * Employees who can be a job's calibration engineer or approving officer:
 * their name, how it is printed on reports and certificates, and their signature image
 * (used when they sign on the report page).
 */
export default function EmployeesPage() {
  const [employees, setEmployees] = useState(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);

  const load = () => api.listEmployees().then(setEmployees).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  async function run(action) {
    setError('');
    try {
      await action();
      await load();
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Employees</h1>
          <p className="muted">Calibration engineers and approving officers, and their signatures</p>
        </div>
        <span className="spacer" />
        {!adding && <button type="button" className="primary with-icon" onClick={() => setAdding(true)}><PlusIcon /> Add employee</button>}
      </div>

      <ErrorBox message={error} />
      {adding && <AddEmployee onCancel={() => setAdding(false)} onAdd={async (data, file) => {
        const ok = await run(async () => {
          const created = await api.createEmployee(data);
          if (file) await api.uploadSignature(created.id, file);
        });
        if (ok) setAdding(false);
      }} />}

      {employees === null && !error && <p className="muted">Loading…</p>}
      {employees?.length === 0 && !adding && <p className="muted">No employees yet. Click "Add employee" to start.</p>}
      {employees?.length > 0 && (
        <div className="card flush scroll-x">
          <table className="list jobs">
            <thead><tr><th>Name</th><th>Name on report / certificate</th><th>Signature</th><th /></tr></thead>
            <tbody>
              {employees.map((e) => (
                <tr key={e.id}>
                  <td className="strong">{e.name}</td>
                  <td>{e.reportName}</td>
                  <td>{e.signature ? <img className="signature-thumb" src={api.signatureUrl(e)} alt={`Signature of ${e.name}`} /> : <span className="muted">No signature yet</span>}</td>
                  <td className="act">
                    <label className="button small with-icon file-button">
                      <UploadIcon /> {e.signature ? 'Replace signature' : 'Upload signature'}
                      <input type="file" accept="image/png,image/jpeg" onChange={(ev) => ev.target.files[0] && run(() => api.uploadSignature(e.id, ev.target.files[0]))} />
                    </label>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function AddEmployee({ onAdd, onCancel }) {
  const [name, setName] = useState('');
  const [reportName, setReportName] = useState('');
  const [reportNameTouched, setReportNameTouched] = useState(false);
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    await onAdd({ name, reportName }, file);
    setBusy(false);
  }

  return (
    <form className="card" onSubmit={submit}>
      <h2>Add employee</h2>
      <div className="grid-2">
        <label>Name *
          <input value={name} required onChange={(e) => { setName(e.target.value); if (!reportNameTouched) setReportName(e.target.value); }} />
        </label>
        <label>Name on report / certificate *
          <input value={reportName} required onChange={(e) => { setReportName(e.target.value); setReportNameTouched(true); }} />
        </label>
        <label>Signature (PNG or JPEG)
          <span className="file-pick">
            <input type="file" accept="image/png,image/jpeg" onChange={(e) => setFile(e.target.files[0] ?? null)} />
            <span className="file-pick-button"><UploadIcon /> Choose image</span>
            <span className={file ? '' : 'muted'}>{file ? file.name : 'No image chosen'}</span>
          </span>
        </label>
        {file && <img className="signature-preview" src={URL.createObjectURL(file)} alt="Signature preview" />}
      </div>
      <div className="actions">
        <span className="spacer" />
        <button type="button" onClick={onCancel}>Cancel</button>
        <button type="submit" className="primary" disabled={busy}>{busy ? 'Saving…' : 'Add employee'}</button>
      </div>
    </form>
  );
}
