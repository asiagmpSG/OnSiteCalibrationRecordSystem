import { useState } from 'react';
import ErrorBox from './ErrorBox.jsx';

/** A new piece of equipment: drying oven by default; pass customer / name to prefill. */
export const EMPTY_EQUIPMENT = {
  profile: 'msd-drying-oven', customerName: '', customerAddress: '', customerEmail: '', name: 'Drying Oven',
  tag: '', manufacturer: '', model: '', serialNo: '', location: '', setPointsText: '', setPointTolerance: '',
};

/** Form values from a stored equipment item. */
export const equipmentToForm = (e) => ({
  profile: e.profile, customerName: e.customer.name, customerAddress: e.customer.addressLines.join('\n'), customerEmail: e.customer.email ?? '',
  name: e.name, tag: e.tag, manufacturer: e.manufacturer, model: e.model, serialNo: e.serialNo, location: e.location,
  setPointsText: (e.setPoints ?? []).map((p) => p.setpoint).join(', '), setPointTolerance: e.setPoints?.[0]?.tolerance ?? '',
});

/** Customer fields of the form, from a stored equipment item (to add more for the same customer). */
export const customerToForm = (e) => ({
  customerName: e.customer.name, customerAddress: e.customer.addressLines.join('\n'), customerEmail: e.customer.email ?? '',
});

/** Set points typed as "30, 50, 70" with one tolerance, for units that keep their own (water baths). */
const unitSetPoints = (f) => (f.setPointsText ?? '').split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean)
  .map((setpoint) => ({ setpoint, tolerance: f.setPointTolerance }));

const toBody = (f, ownPoints) => ({
  profile: f.profile,
  customer: { name: f.customerName, addressLines: f.customerAddress.split('\n'), email: f.customerEmail },
  name: f.name, tag: f.tag, manufacturer: f.manufacturer, model: f.model, serialNo: f.serialNo, location: f.location,
  ...(ownPoints ? { setPoints: unitSetPoints(f) } : {}),
});

/** Add or edit one piece of customer equipment (one physical unit, e.g. oven DOK55). */
export default function EquipmentForm({ initial, profiles, onSave, onCancel }) {
  const [form, setForm] = useState(initial);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });
  const profile = profiles.find((p) => p.code === form.profile);
  // Water baths keep their own set points (from MSD's equipment table); ovens take the setup's.
  const ownPoints = profile?.pointsFrom === 'equipment';

  /** A new type: the default equipment name and tolerance follow, unless typed by hand. */
  function setProfile(e) {
    const next = profiles.find((p) => p.code === e.target.value);
    const wasDefault = !form.name || profiles.some((p) => p.equipmentName === form.name);
    setForm({
      ...form,
      profile: e.target.value,
      name: wasDefault && next ? next.equipmentName : form.name,
      setPointTolerance: form.setPointTolerance || next?.defaultTolerance || '',
    });
  }

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await onSave(toBody(form, ownPoints));
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <div className="grid-2">
        <label>Type (how it is calibrated)
          <select value={form.profile} onChange={setProfile}>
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
        {ownPoints && (
          <>
            <label>Set points (°C) *<input value={form.setPointsText} onChange={set('setPointsText')} required placeholder="e.g. 30, 50, 70" /></label>
            <label>Tolerance (± °C) *<input value={form.setPointTolerance} onChange={set('setPointTolerance')} required placeholder="e.g. 1" /></label>
          </>
        )}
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
