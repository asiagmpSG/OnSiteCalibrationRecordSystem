/**
 * Rebuilds job DOK55 (MSD drying oven, Report No. 1233984) through the API,
 * using the engineer's original files, and prints the results.
 *
 *   npm run demo:dok55 -w @agmp/api
 *
 * Data is saved in the database (DATABASE_URL in apps/api/.env). Running it again
 * creates another job; reference instruments are reused if their serial number already exists.
 */
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.js';
import { config } from '../src/config.js';
import { createStore } from '../src/store.js';
import { createPool } from '../src/db/pool.js';
import { seedEquipmentIfEmpty } from '../src/seed/msd-drying-ovens.js';

const fixtures = new URL('../test/fixtures/dok55/', import.meta.url);
const fixturePath = (name) => fileURLToPath(new URL(name, fixtures));

const pool = createPool(config.databaseUrl);
const store = createStore(pool);
await seedEquipmentIfEmpty(store);
const server = createApp({ store, maxUploadBytes: config.maxUploadBytes }).listen(0);
const base = `http://localhost:${server.address().port}/api`;

async function call(method, path, body) {
  const isForm = body instanceof FormData;
  const res = await fetch(`${base}${path}`, {
    method,
    headers: body && !isForm ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  });
  const data = res.status === 204 ? null : await res.json();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${data?.error}`);
  return data;
}

async function upload(path, field, fileName, extra = {}) {
  const form = new FormData();
  const type = fileName.endsWith('.jpeg') ? 'image/jpeg' : 'text/plain';
  form.append(field, new Blob([await readFile(fixturePath(fileName))], { type }), fileName.split('/').pop());
  for (const [k, val] of Object.entries(extra)) form.append(k, val);
  return call('POST', path, form);
}

async function findOrCreateReference(fields, images) {
  const existing = (await call('GET', '/references')).find((r) => r.serialNo === fields.serialNo);
  if (existing) return call('PUT', `/references/${existing.id}`, fields);
  const ref = await call('POST', '/references', fields);
  for (const image of images) await upload(`/references/${ref.id}/images`, 'image', `certificates/${image}`);
  return call('GET', `/references/${ref.id}`);
}

try {
  const accumac = await findOrCreateReference({
    name: 'AccuMac Precision Thermometer with Digital Indicator (handheld)',
    serialNo: '10130188/20071',
    certificateNo: 'CS260432',
    calibrationLab: 'ISOLAB (Singapore) Pte Ltd',
    dueDate: '2027-01-27',
    importFormat: 'accumac-txt',
    methodLabel: 'Reference RTD',
  }, ['CS260432-page1.jpeg', 'CS260432-page2.jpeg']);

  const thermocouple = await findOrCreateReference({
    name: 'Thermometer with Thermocouple',
    model: 'Type K / testo 440 dP',
    serialNo: 'VP91278/81221498',
    certificateNo: 'CR-260518-02',
    calibrationLab: 'Valutemp Pte Ltd',
    dueDate: '2027-05-18',
    importFormat: 'testo440-csv',
    channel: '°C TC [498]',
    dateFormat: 'MM-DD-YY',
    methodLabel: 'thermocouple sensor',
  }, ['CR-260518-02-page1.jpeg', 'CR-260518-02-page2.jpeg']);

  const dok55 = (await call('GET', '/equipment')).find((e) => e.tag === 'DOK55');
  const job = await call('POST', '/jobs', {
    equipmentId: dok55?.id ?? '',
    reportNo: '1233984',
    jobNo: '670',
    customer: { name: 'MSD International GmBH (Singapore Branch)', addressLines: ['50 Tuas West Drive', 'Singapore 638408'] },
    equipment: { name: 'Drying Oven', tag: 'DOK55', manufacturer: 'Thermo Scientific', serialNo: '42809961' },
    calibrationDate: '2026-12-04',
    recalibrationDate: '2027-12-03',
    engineer: 'Hamuthesh',
    approvingOfficer: 'Poh Zi Xing',
    // Method and results text are generated from the job (see the report).
  });

  // New jobs start with the profile's default set points; replace them with the DOK55 ones.
  for (const sp of job.setPoints) await call('DELETE', `/jobs/${job.id}/set-points/${sp.id}`);

  const sp50 = await call('POST', `/jobs/${job.id}/set-points`, { setpoint: '50', tolerance: '2', referenceId: accumac.id });
  const sp105 = await call('POST', `/jobs/${job.id}/set-points`, { setpoint: '105', tolerance: '2', referenceId: accumac.id });
  const sp300 = await call('POST', `/jobs/${job.id}/set-points`, { setpoint: '300', tolerance: '6', referenceId: thermocouple.id });

  // AccuMac: date from the file name. The app starts at the stable point; the issued report
  // used the engineer's (start) notes, so choose those here.
  await upload(`/jobs/${job.id}/set-points/${sp50.id}/file`, 'file', '261203 50 deg.txt');
  await upload(`/jobs/${job.id}/set-points/${sp105.id}/file`, 'file', '261203 105 deg.txt');
  await call('PUT', `/jobs/${job.id}/set-points/${sp50.id}/window`, { start: '2026-12-03T11:37:14' });
  await call('PUT', `/jobs/${job.id}/set-points/${sp105.id}/window`, { start: '2026-12-03T18:00:29' });
  // testo: no notes in the file, so the window is chosen by the engineer.
  const imp300 = await upload(`/jobs/${job.id}/set-points/${sp300.id}/file`, 'file', '261204 300 deg.csv');
  await call('PUT', `/jobs/${job.id}/set-points/${sp300.id}/window`, { start: '2026-12-04T11:39:12', end: '2026-12-04T14:39:12' });

  const { setPoints } = await call('GET', `/jobs/${job.id}/results`);

  console.log(`\nJob ${job.id}  Report ${job.reportNo}  ${job.equipment.name} (${job.equipment.tag})`);
  console.log(`Saved in the database (${new URL(config.databaseUrl).host})\n`);
  for (const r of setPoints) {
    console.log(`Set point ${r.setpoint} °C (±${r.tolerance})  window ${r.window.start} to ${r.window.end}  readings ${r.readingCount}`);
    console.log(`  Maximum ${r.rounded.max}   Minimum ${r.rounded.min}   Average ${r.rounded.mean}   Largest deviation ${r.exact.largestDeviation}`);
    for (const i of [...r.importIssues, ...r.issues].filter((x) => x.severity !== 'info')) {
      console.log(`  ! ${i.severity}: ${i.message}`);
    }
  }
  console.log(`\n300 °C file: instrument ${imp300.import.instrument.name} S/N ${imp300.import.instrument.serialNo}, channel ${imp300.import.channel}`);
  console.log(`\nReport: start the server (npm run dev -w @agmp/api) and open`);
  console.log(`  http://localhost:${config.port}/api/jobs/${job.id}/report\n`);
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  server.close();
  await pool.end();
}
