import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import ErrorBox from '../components/ErrorBox.jsx';

const EMPTY = {
  profile: 'msd-drying-oven', customerName: '', customerAddress: '', customerEmail: '', name: 'Drying Oven',
  tag: '', manufacturer: '', model: '', serialNo: '', location: '',
};

const toForm = (e) => ({
  profile: e.profile, customerName: e.customer.name, customerAddress: e.customer.addressLines.join('\n'), customerEmail: e.customer.email ?? '',
  name: e.name, tag: e.tag, manufacturer: e.manufacturer, model: e.model, serialNo: e.serialNo, location: e.location,
});

const toBody = (f) => ({
  profile: f.profile,
  customer: { name: f.customerName, addressLines: f.customerAddress.split('\n'), email: f.customerEmail },
  name: f.name, tag: f.tag, manufacturer: f.manufacturer, model: f.model, serialNo: f.serialNo, location: f.location,
});

/** Customer equipment register. Selecting an item on a job fills in its details. */
export default function EquipmentPage() {
  const [items, setItems] = useState(null);
  const [profiles, setProfiles] = useState([]);
  const [editing, setEditing] = useState(null); // null, 'new', or an equipment id
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    try {
      setItems(await api.listEquipment());
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    reload();
    api.profiles().then(setProfiles).catch((e) => setError(e.message));
  }, [reload]);

  const last = items?.at(-1);

  return (
    <>
      <div className="page-head">
        <h1>Equipment</h1>
        <button type="button" className="primary" onClick={() => setEditing('new')}>Add equipment</button>
      </div>
      <ErrorBox message={error} />

      {editing === 'new' && (
        <EquipmentForm
          // A new item starts with the last customer's details, as most items share a customer.
          initial={last ? { ...EMPTY, customerName: last.customer.name, customerAddress: last.customer.addressLines.join('\n'), customerEmail: last.customer.email ?? '' } : EMPTY}
          profiles={profiles}
          onCancel={() => setEditing(null)}
          onSave={async (body) => { await api.createEquipment(body); setEditing(null); await reload(); }}
        />
      )}

      {items?.length === 0 && editing !== 'new' && <p className="muted">No equipment yet.</p>}

      {items?.length > 0 && (
        <table className="list">
          <thead>
            <tr><th>ID / tag</th><th>Equipment</th><th>Customer</th><th>Manufacturer</th><th>Serial number</th><th>Type</th><th></th></tr>
          </thead>
          <tbody>
            {items.map((item) => (editing === item.id ? (
              <tr key={item.id}>
                <td colSpan={7}>
                  <EquipmentForm
                    initial={toForm(item)}
                    profiles={profiles}
                    onCancel={() => setEditing(null)}
                    onSave={async (body) => { await api.updateEquipment(item.id, body); setEditing(null); await reload(); }}
                  />
                </td>
              </tr>
            ) : (
              <tr key={item.id}>
                <td><b>{item.tag}</b></td>
                <td>{item.name}</td>
                <td>{item.customer.name}</td>
                <td>{item.manufacturer || <span className="muted">not set</span>}</td>
                <td>{item.serialNo || <span className="muted">not set</span>}</td>
                <td>{profiles.find((p) => p.code === item.profile)?.name ?? item.profile}</td>
                <td><button type="button" onClick={() => setEditing(item.id)}>Edit</button></td>
              </tr>
            )))}
          </tbody>
        </table>
      )}
    </>
  );
}

function EquipmentForm({ initial, profiles, onSave, onCancel }) {
  const [form, setForm] = useState(initial);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await onSave(toBody(form));
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <div className="grid-2">
        <label>Type (how it is calibrated)
          <select value={form.profile} onChange={set('profile')}>
            {profiles.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}
          </select>
        </label>
        <label>Equipment *<input value={form.name} onChange={set('name')} required /></label>
        <label>ID / tag (as the customer calls it) *<input value={form.tag} onChange={set('tag')} required placeholder="e.g. DOK55" /></label>
        <label>Location<input value={form.location} onChange={set('location')} /></label>
        <label>Manufacturer<input value={form.manufacturer} onChange={set('manufacturer')} /></label>
        <label>Model<input value={form.model} onChange={set('model')} /></label>
        <label>Serial number<input value={form.serialNo} onChange={set('serialNo')} /></label>
        <span />
        <label>Customer *<input value={form.customerName} onChange={set('customerName')} required /></label>
        <label>Customer address (one line per row)<textarea rows={3} value={form.customerAddress} onChange={set('customerAddress')} /></label>
        <label>Customer email<input type="email" value={form.customerEmail} onChange={set('customerEmail')} placeholder="name@company.com" /></label>
      </div>
      <ErrorBox message={error} />
      <div className="actions">
        <button type="submit" className="primary" disabled={saving}>Save</button>
        <button type="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
