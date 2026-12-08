import { useState } from 'react';
import ErrorBox from './ErrorBox.jsx';

/** A new piece of equipment: drying oven by default; pass customer / name to prefill. */
export const EMPTY_EQUIPMENT = {
  profile: 'msd-drying-oven', customerName: '', customerAddress: '', customerEmail: '', name: 'Drying Oven',
  tag: '', manufacturer: '', model: '', serialNo: '', location: '',
};

/** Form values from a stored equipment item. */
export const equipmentToForm = (e) => ({
  profile: e.profile, customerName: e.customer.name, customerAddress: e.customer.addressLines.join('\n'), customerEmail: e.customer.email ?? '',
  name: e.name, tag: e.tag, manufacturer: e.manufacturer, model: e.model, serialNo: e.serialNo, location: e.location,
});

/** Customer fields of the form, from a stored equipment item (to add more for the same customer). */
export const customerToForm = (e) => ({
  customerName: e.customer.name, customerAddress: e.customer.addressLines.join('\n'), customerEmail: e.customer.email ?? '',
});

const toBody = (f) => ({
  profile: f.profile,
  customer: { name: f.customerName, addressLines: f.customerAddress.split('\n'), email: f.customerEmail },
  name: f.name, tag: f.tag, manufacturer: f.manufacturer, model: f.model, serialNo: f.serialNo, location: f.location,
});

/** Add or edit one piece of customer equipment (one physical unit, e.g. oven DOK55). */
export default function EquipmentForm({ initial, profiles, onSave, onCancel }) {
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
