import { useState } from 'react';
import ErrorBox from './ErrorBox.jsx';
import { ChevronDownIcon } from './icons.jsx';

/** Flat form values from a stored job (or empty for a new one). */
function toForm(job) {
  return {
    equipmentId: job?.equipmentId ?? '',
    reportNo: job?.reportNo ?? '',
    jobNo: job?.jobNo ?? '',
    customerName: job?.customer.name ?? '',
    customerAddress: job?.customer.addressLines.join('\n') ?? '',
    customerEmail: job?.customer.email ?? '',
    equipmentName: job?.equipment.name ?? '',
    equipmentTag: job?.equipment.tag ?? '',
    manufacturer: job?.equipment.manufacturer ?? '',
    serialNo: job?.equipment.serialNo ?? '',
    calibrationDate: job?.calibrationDate ?? '',
    recalibrationDate: job?.recalibrationDate ?? '',
    engineer: job?.engineer ?? '',
    approvingOfficer: job?.approvingOfficer ?? '',
    engineerId: job?.engineerId ?? '',
    approvingOfficerId: job?.approvingOfficerId ?? '',
  };
}

/** Request body for the server from the form values. */
function toBody(f) {
  return {
    equipmentId: f.equipmentId,
    reportNo: f.reportNo,
    jobNo: f.jobNo,
    customer: { name: f.customerName, addressLines: f.customerAddress.split('\n'), email: f.customerEmail },
    equipment: { name: f.equipmentName, tag: f.equipmentTag, manufacturer: f.manufacturer, serialNo: f.serialNo },
    calibrationDate: f.calibrationDate,
    recalibrationDate: f.recalibrationDate,
    // The server prints the chosen employee's "name on report".
    engineer: f.engineer,
    approvingOfficer: f.approvingOfficer,
    engineerId: f.engineerId,
    approvingOfficerId: f.approvingOfficerId,
  };
}

/** Form fields filled in from a unit of the equipment register. */
function equipmentFields(item) {
  return {
    equipmentId: item.id,
    customerName: item.customer.name,
    customerAddress: item.customer.addressLines.join('\n'),
    customerEmail: item.customer.email ?? '',
    equipmentName: item.name,
    equipmentTag: item.tag,
    manufacturer: item.manufacturer,
    serialNo: item.serialNo,
  };
}

/** Calibration date + 1 year - 1 day (the convention on the MSD reports). Can be changed by hand. */
function oneYearLess1Day(date) {
  if (!date) return '';
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y + 1, m - 1, d - 1)).toISOString().slice(0, 10);
}

/**
 * Step 1: report details. Choosing the equipment fills in the customer and equipment
 * fields (still editable). onSave receives only these fields.
 */
export default function JobForm({ job, equipment, employees = [], presetEquipmentId = null, onSave }) {
  // "New job for DOK55" (from the unit's page) starts with that unit chosen.
  const preset = !job && presetEquipmentId ? equipment.find((e) => e.id === presetEquipmentId) : null;
  // Phones show the main fields only; the rest folds under "More details".
  const [showMore, setShowMore] = useState(false);
  const [form, setForm] = useState(() => ({ ...toForm(job), ...(preset ? equipmentFields(preset) : {}) }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  // Two-step choice: equipment type (e.g. Drying Oven), then its ID (e.g. DOK55).
  const types = [...new Set(equipment.map((item) => item.name))].sort();
  const [type, setType] = useState(() => equipment.find((item) => item.id === (job?.equipmentId ?? preset?.id))?.name ?? (types.length === 1 ? types[0] : ''));

  const update = (changes) => {
    setForm((f) => ({ ...f, ...changes }));
    setSaved(false);
  };
  const set = (field) => (e) => update({ [field]: e.target.value });

  function chooseEquipment(id) {
    const item = equipment.find((e) => e.id === id);
    if (!item) return update({ equipmentId: '' });
    update(equipmentFields(item));
  }

  function changeCalibrationDate(e) {
    const calibrationDate = e.target.value;
    // Follow the calibration date unless the recalibration date was typed in by hand.
    const followed = !form.recalibrationDate || form.recalibrationDate === oneYearLess1Day(form.calibrationDate);
    update({ calibrationDate, ...(followed ? { recalibrationDate: oneYearLess1Day(calibrationDate) } : {}) });
  }

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await onSave(toBody(form));
      setSaved(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className={`card job-form${showMore ? ' show-more' : ''}`} onSubmit={submit} onInvalidCapture={() => setShowMore(true)}>


      <div className="equipment-pick">
        <label>
          Equipment type
          <select value={type} onChange={(e) => { setType(e.target.value); chooseEquipment(''); }}>
            <option value="">Choose…</option>
            {types.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        <label>
          Equipment ID
          <select value={form.equipmentId} onChange={(e) => chooseEquipment(e.target.value)} disabled={!type}>
            <option value="">{type ? 'Choose…' : 'Choose the type first'}</option>
            {equipment.filter((item) => item.name === type).map((item) => (
              <option key={item.id} value={item.id}>{item.tag}{item.location ? ` · ${item.location}` : ''}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="grid-2">
        <label>Report No.<input value={form.reportNo} onChange={set('reportNo')} /></label>
        <label className="secondary">Job No.<input value={form.jobNo} onChange={set('jobNo')} /></label>
        <label className="secondary">Customer *<input value={form.customerName} onChange={set('customerName')} required /></label>
        <label className="secondary">Customer address (one line per row)<textarea rows={3} value={form.customerAddress} onChange={set('customerAddress')} /></label>
        <label className="secondary">Equipment *<input value={form.equipmentName} onChange={set('equipmentName')} required /></label>
        <label className="secondary">Equipment ID / tag<input value={form.equipmentTag} onChange={set('equipmentTag')} /></label>
        <label className="secondary">Manufacturer<input value={form.manufacturer} onChange={set('manufacturer')} /></label>
        <label className="secondary">Serial number<input value={form.serialNo} onChange={set('serialNo')} /></label>
        <label>Calibration date<input type="date" value={form.calibrationDate} onChange={changeCalibrationDate} /></label>
        <label className="secondary">Recalibration date (calibration date + 1 year − 1 day)<input type="date" value={form.recalibrationDate} onChange={set('recalibrationDate')} /></label>
        <EmployeeSelect label="Calibration engineer" value={form.engineerId} typed={form.engineer} onChange={set('engineerId')}
          employees={employees.filter((e) => e.role && e.role !== 'hr')} hint="Only employees with a login can sign." />
        <EmployeeSelect label="Approving officer" value={form.approvingOfficerId} typed={form.approvingOfficer} onChange={set('approvingOfficerId')}
          employees={employees.filter((e) => APPROVER_ROLES.includes(e.role) && e.id !== form.engineerId)} hint="Head Calibration Engineer or Management." />
      </div>

      <button type="button" className="more-toggle mobile-only" aria-expanded={showMore} onClick={() => setShowMore(!showMore)}>
        <span>{showMore ? 'Fewer details' : 'More details'} {!showMore && <span className="muted">job no., customer, serial…</span>}</span>
        <ChevronDownIcon />
      </button>

      <ErrorBox message={error} />
      <div className="actions">
        <span className="spacer" />
        {saved && <span className="ok">Saved</span>}
        <button type="submit" className="primary" disabled={saving}>{saving ? 'Saving…' : job ? 'Save & next' : 'Create job & next'}</button>
      </div>
    </form>
  );
}

/**
 * Choose an employee. A name typed on an older job (before the employee list) shows as
 * "not in the employee list" until someone is chosen.
 */
function EmployeeSelect({ label, value, typed, employees, onChange, hint }) {
  return (
    <label>{label}
      <select value={value} onChange={onChange}>
        <option value="">{typed && !value ? `${typed} (not in the employee list)` : 'Choose…'}</option>
        {employees.map((e) => (
          <option key={e.id} value={e.id}>{e.name}</option>
        ))}
        {value && !employees.some((e) => e.id === value) && <option value={value}>{typed || 'Chosen before'} (can't sign)</option>}
      </select>
      <span className="small muted">{employees.length === 0 ? <>Nobody can be chosen yet. Check logins on the <a href="#/employees">Employees</a> page.</> : hint}</span>
    </label>
  );
}

// Who may be the approving officer (same rule as the server).
const APPROVER_ROLES = ['head', 'management'];
