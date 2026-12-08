import { useState } from 'react';
import { api } from '../api.js';
import { useRegister } from '../useRegister.js';
import { unitStatus, customersFrom, customerHref, typeHref } from '../status.js';
import { formatDate } from '../format.js';
import ErrorBox from '../components/ErrorBox.jsx';
import EquipmentForm, { EMPTY_EQUIPMENT, customerToForm } from '../components/EquipmentForm.jsx';
import { BuildingIcon, ChevronIcon, OvenIcon, PlusIcon } from '../components/icons.jsx';

/**
 * Customers → a customer's equipment types → the units of one type.
 *   #/customers                 all customers ("new": add one)
 *   #/customers/<name>          one customer: equipment types with counts
 *   #/customers/<name>/<type>   the units of one type (e.g. the drying ovens), with status
 * Customers are taken from the equipment register (each unit holds its customer).
 */
export default function CustomersPage({ customer, type, adding }) {
  const { data, error, reload } = useRegister();
  if (error) return <ErrorBox message={error} />;
  if (!data) return <p className="muted">Loading…</p>;
  if (customer && type) return <UnitsOfType data={data} customer={customer} type={type} reload={reload} />;
  if (customer) return <OneCustomer data={data} name={customer} reload={reload} />;
  return <AllCustomers data={data} adding={adding} reload={reload} />;
}

function Crumbs({ customer, type }) {
  return (
    <div className="crumbs">
      <a href="#/customers">Customers</a>
      {customer && <> / {type ? <a href={customerHref(customer)}>{customer}</a> : customer}</>}
      {type && <> / {type}</>}
    </div>
  );
}

function counts(units, jobs) {
  const c = { calibrated: 0, signature: 0, progress: 0, none: 0 };
  for (const u of units) c[unitStatus(u, jobs).key] += 1;
  return c;
}

function AllCustomers({ data, adding, reload }) {
  const customers = customersFrom(data.equipment);
  return (
    <>
      <Crumbs />
      <div className="page-head">
        <div><h1>Customers</h1><p className="muted">Choose a customer to see their equipment</p></div>
        <span className="spacer" />
        {!adding && <a className="button primary with-icon" href="#/customers/new"><PlusIcon /> Add customer</a>}
      </div>
      {adding && (
        <>
          <p className="muted">A customer is added with their first piece of equipment.</p>
          <EquipmentForm
            initial={EMPTY_EQUIPMENT}
            profiles={data.profiles}
            onCancel={() => { window.location.hash = '#/customers'; }}
            onSave={async (body) => { await api.createEquipment(body); await reload(); window.location.hash = customerHref(body.customer.name); }}
          />
        </>
      )}
      <div className="tile-grid">
        {customers.map((c) => {
          const n = counts(c.units, data.jobs);
          return (
            <a key={c.name} className="card tile" href={customerHref(c.name)}>
              <div className="tile-top"><span className="tile-icon"><BuildingIcon /></span><b className="grow">{c.name}</b><ChevronIcon /></div>
              <div className="muted small">{c.sample.customer.addressLines.filter(Boolean).join(', ')}</div>
              <div className="muted small">{c.units.length} unit{c.units.length === 1 ? '' : 's'} · {n.calibrated} calibrated</div>
            </a>
          );
        })}
      </div>
      {customers.length === 0 && !adding && <p className="muted">No customers yet.</p>}
    </>
  );
}

function OneCustomer({ data, name, reload }) {
  const units = data.equipment.filter((e) => e.customer.name === name);
  const [mode, setMode] = useState(null); // null | 'add' | 'edit'
  if (units.length === 0) return <><Crumbs /><p className="muted">Customer "{name}" not found.</p></>;
  const sample = units[0];
  const types = [...new Set(units.map((u) => u.name))].sort();

  return (
    <>
      <Crumbs customer={name} />
      <div className="page-head">
        <div>
          <h1>{name}</h1>
          <p className="muted">{[sample.customer.addressLines.filter(Boolean).join(', '), sample.customer.email].filter(Boolean).join(' · ')}</p>
        </div>
        <span className="spacer" />
        {!mode && <button type="button" onClick={() => setMode('edit')}>Edit customer</button>}
      </div>

      {mode === 'edit' && (
        <EditCustomer
          units={units}
          onCancel={() => setMode(null)}
          onSaved={async (newName) => { await reload(); setMode(null); if (newName !== name) window.location.hash = customerHref(newName); }}
        />
      )}

      <h2>Equipment</h2>
      <div className="tile-grid">
        {types.map((type) => {
          const ofType = units.filter((u) => u.name === type);
          const n = counts(ofType, data.jobs);
          const profile = data.profiles.find((p) => p.code === ofType[0].profile);
          return (
            <a key={type} className="card tile" href={typeHref(name, type)}>
              <div className="tile-top">
                <span className="tile-icon big"><OvenIcon /></span>
                <div className="grow"><div className="tile-title">{type}</div><div className="muted small">{profile ? `${profile.procedure} · ${profile.testName}` : ''}</div></div>
              </div>
              <div className="tile-counts">
                <div><b>{ofType.length}</b><span>units</span></div>
                <div><b className="c-ok">{n.calibrated}</b><span>calibrated</span></div>
                <div><b className="c-prog">{n.progress + n.signature}</b><span>in progress</span></div>
                <div><b>{n.none}</b><span>not yet</span></div>
              </div>
              <span className="more-link">View {type.toLowerCase()}s →</span>
            </a>
          );
        })}
        {mode !== 'add' && (
          <button type="button" className="tile-add" onClick={() => setMode('add')}><PlusIcon /> Add equipment</button>
        )}
      </div>
      {mode === 'add' && (
        <EquipmentForm
          initial={{ ...EMPTY_EQUIPMENT, ...customerToForm(sample) }}
          profiles={data.profiles}
          onCancel={() => setMode(null)}
          onSave={async (body) => { await api.createEquipment(body); await reload(); setMode(null); }}
        />
      )}
    </>
  );
}

/** Change the customer's name, address or email on all of their units. */
function EditCustomer({ units, onCancel, onSaved }) {
  const c = units[0].customer;
  const [name, setName] = useState(c.name);
  const [address, setAddress] = useState(c.addressLines.join('\n'));
  const [email, setEmail] = useState(c.email ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const customer = { name, addressLines: address.split('\n'), email };
      for (const u of units) {
        await api.updateEquipment(u.id, { profile: u.profile, customer, name: u.name, tag: u.tag, manufacturer: u.manufacturer, model: u.model, serialNo: u.serialNo, location: u.location });
      }
      await onSaved(name);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h2>Edit customer</h2>
      <div className="grid-2">
        <label>Customer *<input value={name} required onChange={(e) => setName(e.target.value)} /></label>
        <label>Customer email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.com" /></label>
        <label>Address (one line per row)<textarea rows={3} value={address} onChange={(e) => setAddress(e.target.value)} /></label>
      </div>
      <p className="muted small">Changes every unit of this customer. Jobs already made keep the details they were made with.</p>
      <ErrorBox message={error} />
      <div className="actions">
        <span className="spacer" />
        <button type="button" onClick={onCancel}>Cancel</button>
        <button type="submit" className="primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
  );
}

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'calibrated', label: 'Calibrated' },
  { key: 'active', label: 'In progress' },
  { key: 'none', label: 'Not calibrated yet' },
];
const matches = (filter, key) => filter === 'all' || filter === key || (filter === 'active' && (key === 'progress' || key === 'signature'));

function UnitsOfType({ data, customer, type, reload }) {
  const [filter, setFilter] = useState('all');
  const [adding, setAdding] = useState(false);
  const units = data.equipment.filter((e) => e.customer.name === customer && e.name === type)
    .map((u) => ({ unit: u, status: unitStatus(u, data.jobs) }));
  const shown = units.filter(({ status }) => matches(filter, status.key));
  const plural = `${type}s`;

  return (
    <>
      <Crumbs customer={customer} type={type} />
      <div className="page-head">
        <div><h1>{plural}</h1><p className="muted">{customer} · {units.length} unit{units.length === 1 ? '' : 's'}</p></div>
        <span className="spacer" />
        {!adding && <button type="button" className="with-icon" onClick={() => setAdding(true)}><PlusIcon /> Add {type.toLowerCase()}</button>}
      </div>
      {adding && (
        <EquipmentForm
          initial={{ ...EMPTY_EQUIPMENT, ...customerToForm(units[0]?.unit ?? data.equipment.find((e) => e.customer.name === customer)), name: type, profile: units[0]?.unit.profile ?? EMPTY_EQUIPMENT.profile }}
          profiles={data.profiles}
          onCancel={() => setAdding(false)}
          onSave={async (body) => { await api.createEquipment(body); await reload(); setAdding(false); }}
        />
      )}
      <div className="chips" role="tablist" aria-label="Filter units">
        {FILTERS.map((f) => (
          <button key={f.key} type="button" role="tab" aria-selected={filter === f.key} className={`chip ${filter === f.key ? 'on' : ''}`} onClick={() => setFilter(f.key)}>
            {f.label} · {units.filter(({ status }) => matches(f.key, status.key)).length}
          </button>
        ))}
      </div>
      <div className="tile-grid units">
        {shown.map(({ unit, status }) => (
          <a key={unit.id} className="card tile" href={`#/equipment/${unit.id}`}>
            <div className="tile-top"><b className="grow unit-tag">{unit.tag}</b><span className={`status ${status.key}`}>{status.label}</span></div>
            <div className="muted small">{[unit.manufacturer, unit.serialNo].filter(Boolean).join(' · ') || 'Manufacturer not entered'}</div>
            <div className="unit-dates">
              <div><span>Last calibration</span>{formatDate(status.last) || '—'}</div>
              <div><span>Next due</span>{formatDate(status.due) || '—'}</div>
            </div>
          </a>
        ))}
      </div>
    </>
  );
}
