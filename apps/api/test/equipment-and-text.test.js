import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.js';
import { createStore } from '../src/store.js';
import { seedEquipmentIfEmpty } from '../src/seed/msd-drying-ovens.js';

/** Equipment register, job autofill link, and the generated results statement. */

let dataDir;
let server;
let base;

async function call(method, url, body) {
  const isForm = body instanceof FormData;
  const res = await fetch(`${base}${url}`, {
    method,
    headers: body && !isForm ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  });
  return { status: res.status, body: res.status === 204 ? null : await res.json() };
}

/** New jobs start with the profile's default set points; tests that add their own start empty. */
async function clearSetPoints(job) {
  for (const sp of job.setPoints) await call('DELETE', `/jobs/${job.id}/set-points/${sp.id}`);
  return { ...job, setPoints: [] };
}

beforeAll(async () => {
  dataDir = await mkdtemp(path.join(tmpdir(), 'agmp-eq-'));
  await seedEquipmentIfEmpty(createStore(dataDir));
  server = createApp({ dataDir }).listen(0);
  base = `http://localhost:${server.address().port}/api`;
});

afterAll(async () => {
  server.close();
  await rm(dataDir, { recursive: true, force: true });
});

describe('equipment register', () => {
  it('starts with the MSD drying ovens, ovens and water baths', async () => {
    const { body } = await call('GET', '/equipment');
    const tags = (name) => body.filter((e) => e.name === name).map((e) => e.tag).sort();
    expect(tags('Drying Oven')).toEqual(['DOK55', 'DOK56', 'DOL60', 'DQCDO02', 'QCDO04', 'QCDO05', 'QCDO07', 'TQCDO03']);
    expect(tags('Oven')).toEqual(['BQUOVN08', 'BQUOVN09', 'DQCDO01', 'OVNJ68']);
    expect(tags('Water Bath')).toEqual(['CRE26', 'WBA49', 'WBB65', 'WBC67', 'WBK72', 'WBK73', 'WBK74', 'WBK75', 'WBK76']);
    const points = (tag) => body.find((e) => e.tag === tag).setPoints.map((p) => `${p.setpoint}±${p.tolerance}`).join(' ');
    expect(points('WBK72')).toBe('40±1 70±1 95±1');
    expect(points('WBC67')).toBe('30±1 50±1 70±1');
    expect(points('CRE26')).toBe('25±1');
    const dok55 = body.find((e) => e.tag === 'DOK55');
    expect(dok55).toMatchObject({ profile: 'msd-drying-oven', name: 'Drying Oven', manufacturer: 'Thermo Scientific', serialNo: '42809961' });
    expect(dok55.customer).toMatchObject({ name: 'MSD International GmBH (Singapore Branch)', addressLines: ['50 Tuas West Drive', 'Singapore 638408'] });
  });

  it('does not add the units twice', async () => {
    expect(await seedEquipmentIfEmpty(createStore(dataDir))).toBe(0);
    expect((await call('GET', '/equipment')).body).toHaveLength(25);
  });

  it('adds and edits equipment', async () => {
    const created = await call('POST', '/equipment', {
      profile: 'msd-drying-oven', customer: { name: 'MSD' }, name: 'Drying Oven', tag: 'NEW01',
    });
    expect(created.status).toBe(201);
    const edited = await call('PUT', `/equipment/${created.body.id}`, { ...created.body, serialNo: 'SN-1' });
    expect(edited.body.serialNo).toBe('SN-1');
  });

  it('requires a tag and a known type', async () => {
    expect((await call('POST', '/equipment', { profile: 'msd-drying-oven', customer: { name: 'MSD' }, name: 'Oven' })).status).toBe(400);
    expect((await call('POST', '/equipment', { profile: 'furnace', customer: { name: 'MSD' }, name: 'Oven', tag: 'X' })).status).toBe(400);
  });

  it('links a job to its equipment and rejects unknown equipment', async () => {
    const dok55 = (await call('GET', '/equipment')).body.find((e) => e.tag === 'DOK55');
    const job = await call('POST', '/jobs', { equipmentId: dok55.id, customer: { name: 'MSD' }, equipment: { name: 'Drying Oven' } });
    expect(job.body).toMatchObject({ equipmentId: dok55.id, profile: 'msd-drying-oven' });
    const bad = await call('POST', '/jobs', { equipmentId: 'eq-00000000', customer: { name: 'MSD' }, equipment: { name: 'Drying Oven' } });
    expect(bad.status).toBe(400);
  });
});

describe('drying oven profile (WI-4930)', () => {
  it('offers only the Performance Check, with the Table 1 points', async () => {
    const [profile] = (await call('GET', '/profiles')).body;
    expect(Object.keys(profile.tests)).toEqual(['performance']);
    expect(profile.tests.performance.points).toEqual([
      { setpoint: '50', tolerance: '2' }, { setpoint: '105', tolerance: '2' }, { setpoint: '300', tolerance: '6' },
    ]);
    expect(profile.recording).toEqual({ durationSeconds: 10800, durationOptionsHours: [3, 4], intervalSeconds: 600 });
  });
});

describe('generated results statement', () => {
  it('makes no "within" claim when a reading is outside tolerance, and warns', async () => {
    // 10 Apr 2026 testo file at 300 °C: one reading of 306.1 (deviation +6.1, tolerance ± 6).
    const ref = (await call('POST', '/references', { name: 'TC', serialNo: 'S', certificateNo: 'C', dueDate: '2027-01-01', importFormat: 'testo440-csv' })).body;
    const job = await clearSetPoints((await call('POST', '/jobs', { customer: { name: 'MSD' }, equipment: { name: 'Drying Oven' } })).body);
    const sp = (await call('POST', `/jobs/${job.id}/set-points`, { setpoint: '300', tolerance: '6', referenceId: ref.id })).body;
    const form = new FormData();
    const file = fileURLToPath(new URL('./fixtures/testo-2026-04-10/20260410_140406_log.csv', import.meta.url));
    form.append('file', new Blob([await readFile(file)]), '20260410_140406_log.csv');
    await call('POST', `/jobs/${job.id}/set-points/${sp.id}/file`, form);
    await call('PUT', `/jobs/${job.id}/set-points/${sp.id}/window`, { start: '2026-04-10T10:50:01', end: '2026-04-10T14:00:01' });

    const results = (await call('GET', `/jobs/${job.id}/set-points/${sp.id}/results`)).body;
    expect(results.readingsOutsideTolerance).toBe(1);

    const text = (await call('GET', `/jobs/${job.id}/report-text`)).body;
    expect(text.resultsAreGenerated).toBe(true);
    expect(text.resultsParagraphs).toEqual(['The maximum, minimum and average reference readings for each set point are shown below.']);
    expect(text.warnings.some((w) => w.includes('1 reading outside ± 6 °C') && w.includes('6.1') && w.includes('The procedure requires all recorded temperatures'))).toBe(true);
  });

  it('always uses the generated text, even if a job has old hand-written text', async () => {
    const job = (await call('POST', '/jobs', { customer: { name: 'MSD' }, equipment: { name: 'Drying Oven' }, resultsText: 'Own wording.' })).body;
    const text = (await call('GET', `/jobs/${job.id}/report-text`)).body;
    expect(text.resultsAreGenerated).toBe(true);
    expect(text.resultsParagraphs).not.toContain('Own wording.');
  });
});
