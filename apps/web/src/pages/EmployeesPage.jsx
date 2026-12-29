import { useEffect, useState } from 'react';
import { api } from '../api.js';
import ErrorBox from '../components/ErrorBox.jsx';
import { PlusIcon, UploadIcon, PencilIcon } from '../components/icons.jsx';

/**
 * Employees who can be a job's calibration engineer or approving officer:
 * their name, how it is printed on reports and certificates, and their signature image
 * (used when they sign on the report page).
 */
export default function EmployeesPage() {
  const [employees, setEmployees] = useState(() => api.last('/employees') ?? null);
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
          <table className="list jobs stack">
            <thead><tr><th>Name</th><th>Name on report / certificate</th><th>Login</th><th>Signature</th><th /></tr></thead>
            <tbody>
              {employees.map((e) => (
                <EmployeeRow key={e.id} employee={e} run={run} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function AddEmployee({ onAdd, onCancel }) {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [reportName, setReportName] = useState('');
  const [reportNameTouched, setReportNameTouched] = useState(false);
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    await onAdd({ code, name, reportName }, file);
    setBusy(false);
  }

  return (
    <form className="card" onSubmit={submit}>
      <h2>Add employee</h2>
      <div className="grid-2">
        <label>Employee code *
          <input value={code} required placeholder="e.g. A046" onChange={(e) => setCode(e.target.value)} />
        </label>
        <span />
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

/**
 * One employee. "Edit" changes the name and the name on report; reports not signed yet
 * print the new name, signed ones keep the name they were signed under.
 */
function EmployeeRow({ employee: e, run }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(e.name);
  const [reportName, setReportName] = useState(e.reportName);

  async function save(event) {
    event.preventDefault();
    if (await run(() => api.updateEmployee(e.id, { name, reportName }))) setEditing(false);
  }

  return (
    <tr>
      {editing ? (
        <>
          <td><input aria-label="Name" value={name} required onChange={(ev) => setName(ev.target.value)} form={`edit-${e.id}`} /></td>
          <td><input aria-label="Name on report / certificate" value={reportName} required onChange={(ev) => setReportName(ev.target.value)} form={`edit-${e.id}`} /></td>
        </>
      ) : (
        <>
          <td className="strong stack-head">{e.name}</td>
          <td data-label="On report">{e.reportName}</td>
        </>
      )}
      <td data-label="Login">{e.role ? ROLE_LABELS[e.role] ?? e.role : <span className="muted">No login</span>}</td>
      <td data-label="Signature">{e.signature ? <img className="signature-thumb" loading="lazy" src={api.signatureUrl(e)} alt={`Signature of ${e.name}`} /> : <span className="muted">No signature yet</span>}</td>
      <td className="act">
        {editing ? (
          <form id={`edit-${e.id}`} className="row-actions" onSubmit={save}>
            <button type="button" className="small" onClick={() => { setEditing(false); setName(e.name); setReportName(e.reportName); }}>Cancel</button>
            <button type="submit" className="small primary">Save</button>
          </form>
        ) : (
          <div className="row-actions">
            <button type="button" className="small with-icon" onClick={() => setEditing(true)}><PencilIcon /> Edit</button>
            <label className="button small with-icon file-button">
              <UploadIcon /> {e.signature ? 'Replace signature' : 'Upload signature'}
              <input type="file" accept="image/png,image/jpeg" onChange={(ev) => ev.target.files[0] && run(() => api.uploadSignature(e.id, ev.target.files[0]))} />
            </label>
          </div>
        )}
      </td>
    </tr>
  );
}

// Login roles of the calibration lab system
const ROLE_LABELS = { intern: 'Intern', engineer: 'Calibration Engineer', head: 'Head Calibration Engineer', management: 'Management', hr: 'HR' };
