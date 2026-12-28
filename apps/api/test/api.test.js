import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { createApp } from '../src/app.js';

/**
 * End-to-end API test on a temporary data folder:
 * builds job DOK55 from the original files and checks the report values.
 */

const fixture = (name) => fileURLToPath(new URL(`./fixtures/dok55/${name}`, import.meta.url));

let dataDir;
let server;
let base;

beforeAll(async () => {
  dataDir = await mkdtemp(path.join(tmpdir(), 'agmp-test-'));
  server = createApp({ dataDir }).listen(0);
  base = `http://localhost:${server.address().port}/api`;
});

afterAll(async () => {
  server.close();
  await rm(dataDir, { recursive: true, force: true });
});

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

async function fileForm(field, name, extra = {}) {
  const form = new FormData();
  const type = name.endsWith('.jpeg') ? 'image/jpeg' : 'text/plain';
  form.append(field, new Blob([await readFile(fixture(name))], { type }), path.basename(name));
  for (const [k, v] of Object.entries(extra)) form.append(k, v);
  return form;
}

describe('reference instruments', () => {
  it('rejects missing required fields', async () => {
    const res = await call('POST', '/references', { name: 'x' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/serialNo/);
  });

  it('stores certificate images and serves them back unchanged', async () => {
    const { body: ref } = await call('POST', '/references', {
      name: 'AccuMac', serialNo: '10130188/20071', certificateNo: 'CS260432', dueDate: '2027-01-27', importFormat: 'accumac-txt',
    });
    const { status, body } = await call('POST', `/references/${ref.id}/images`, await fileForm('image', 'certificates/CS260432-page1.jpeg'));
    expect(status).toBe(201);
    expect(body.certificateImages).toHaveLength(1);

    const res = await fetch(`${base}/references/${ref.id}/images/${body.certificateImages[0].storedName}`);
    const served = Buffer.from(await res.arrayBuffer());
    const original = await readFile(fixture('certificates/CS260432-page1.jpeg'));
    expect(served.equals(original)).toBe(true);
  });

  it('refuses non-image certificate files', async () => {
    const { body: ref } = await call('POST', '/references', {
      name: 'X', serialNo: 'S1', certificateNo: 'C1', dueDate: '2027-01-01', importFormat: 'manual',
    });
    const res = await call('POST', `/references/${ref.id}/images`, await fileForm('image', '261203 50 deg.txt'));
    expect(res.status).toBe(400);
  });
});

describe('job DOK55 end to end', () => {
  let job;
  let accumac;
  let testo;

  beforeAll(async () => {
    accumac = (await call('POST', '/references', {
      name: 'AccuMac Precision Thermometer', serialNo: '10130188/20071-b', certificateNo: 'CS260432', dueDate: '2027-01-27', importFormat: 'accumac-txt',
    })).body;
    testo = (await call('POST', '/references', {
      name: 'Thermometer with Thermocouple', serialNo: 'VP91278/81221498', certificateNo: 'CR-260518-02', dueDate: '2027-05-18', importFormat: 'testo440-csv', channel: '°C TC [498]',
    })).body;
    job = (await call('POST', '/jobs', {
      reportNo: '1233984', jobNo: '670',
      customer: { name: 'MSD International GmBH (Singapore Branch)', addressLines: ['50 Tuas West Drive', 'Singapore 638408'] },
      equipment: { name: 'Drying Oven', tag: 'DOK55', manufacturer: 'Thermo Scientific', serialNo: '42809961' },
      calibrationDate: '2026-12-04', recalibrationDate: '2027-12-03', engineer: 'Hamuthesh', approvingOfficer: 'Poh Zi Xing',
    })).body;
    job = await clearSetPoints(job);
  });

  it('keeps the uploaded file byte for byte, starts at the stable point, and offers the (start) note', async () => {
    const sp = (await call('POST', `/jobs/${job.id}/set-points`, { setpoint: '50', tolerance: '2', referenceId: accumac.id })).body;
    const { status, body } = await call('POST', `/jobs/${job.id}/set-points/${sp.id}/file`, await fileForm('file', '261203 50 deg.txt'));
    expect(status).toBe(201);
    expect(body.setPoint.data.recordingDate).toBe('2026-12-03');
    // Default: the most stable 3 h of the recording.
    expect(body.setPoint.window.start).toBe('2026-12-03T11:27:13');
    expect(body.setPoint.windowSource).toBe('stable');
    // The engineer chooses the (start) note, as in the issued DOK55 report.
    const noted = await call('PUT', `/jobs/${job.id}/set-points/${sp.id}/window`, { start: '2026-12-03T11:37:14' });
    expect(noted.body.window).toEqual({ start: '2026-12-03T11:37:14', end: '2026-12-03T14:37:21' });
    expect(noted.body.windowSource).toBe('marker');

    const original = await readFile(fixture('261203 50 deg.txt'));
    expect(body.setPoint.data.sha256).toBe(createHash('sha256').update(original).digest('hex'));
    const stored = await readdir(path.join(dataDir, 'jobs', job.id, 'files'));
    expect((await readFile(path.join(dataDir, 'jobs', job.id, 'files', stored[0]))).equals(original)).toBe(true);
  });

  it('starts the window where the readings stabilise, and matches the report', async () => {
    const sp = (await call('POST', `/jobs/${job.id}/set-points`, { setpoint: '300', tolerance: '6', referenceId: testo.id })).body;
    const imp = await call('POST', `/jobs/${job.id}/set-points/${sp.id}/file`, await fileForm('file', '261204 300 deg.csv'));
    expect(imp.body.import.channel).toBe('°C TC [498]');
    expect(imp.body.import.issues.map((i) => i.code)).toContain('count_mismatch');
    // The most stable 3 h of the recording (smallest spread).
    expect(imp.body.setPoint.window).toEqual({ start: '2026-12-04T11:49:12', end: '2026-12-04T14:49:12' });
    expect(imp.body.setPoint.windowSource).toBe('stable');

    // The issued DOK55 report used 11:39:12 → 14:39:12.
    await call('PUT', `/jobs/${job.id}/set-points/${sp.id}/window`, { start: '2026-12-04T11:39:12', end: '2026-12-04T14:39:12' });
    const after = await call('GET', `/jobs/${job.id}/set-points/${sp.id}/results`);
    expect(after.body.ready).toBe(true);
    expect(after.body.readingCount).toBe(19);
    expect(after.body.rounded).toEqual({ max: '303.3', min: '302.4', mean: '303.1' });
  });

  it('gives results for all set points of the job', async () => {
    const sp = (await call('POST', `/jobs/${job.id}/set-points`, { setpoint: '105', tolerance: '2', referenceId: accumac.id })).body;
    await call('POST', `/jobs/${job.id}/set-points/${sp.id}/file`, await fileForm('file', '261203 105 deg.txt'));
    await call('PUT', `/jobs/${job.id}/set-points/${sp.id}/window`, { start: '2026-12-03T18:00:29' }); // as in the issued report
    const { body } = await call('GET', `/jobs/${job.id}/results`);
    const bySetpoint = Object.fromEntries(body.setPoints.map((r) => [r.setpoint, r.rounded]));
    expect(bySetpoint).toEqual({
      50: { max: '49.88', min: '49.85', mean: '49.87' },
      300: { max: '303.3', min: '302.4', mean: '303.1' },
      105: { max: '105.18', min: '105.11', mean: '105.15' },
    });
  });

  it('asks for a date when an AccuMac file name has none', async () => {
    const sp = (await call('POST', `/jobs/${job.id}/set-points`, { setpoint: '50', tolerance: '2', referenceId: accumac.id })).body;
    const form = new FormData();
    form.append('file', new Blob([await readFile(fixture('261203 50 deg.txt'))]), 'data.txt');
    const res = await call('POST', `/jobs/${job.id}/set-points/${sp.id}/file`, form);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/recordingDate/);
  });

  it('accepts manual entry and calculates from it', async () => {
    const sp = (await call('POST', `/jobs/${job.id}/set-points`, { setpoint: '50', tolerance: '2', referenceId: accumac.id })).body;
    const manual = await call('PUT', `/jobs/${job.id}/set-points/${sp.id}/manual`, {
      recordingDate: '2026-12-03',
      rows: [{ time: '10:00:00', value: '49.90' }, { time: '10:10:00', value: '50.10' }, { time: '10:20:00', value: '49.95' }],
    });
    expect(manual.body.import.readingCount).toBe(3);
    await call('PUT', `/jobs/${job.id}/set-points/${sp.id}/window`, { start: '2026-12-03T10:00:00', end: '2026-12-03T10:20:00' });
    const res = await call('GET', `/jobs/${job.id}/set-points/${sp.id}/results`);
    expect(res.body.rounded).toEqual({ max: '50.10', min: '49.90', mean: '49.98' });
    expect(res.body.issues.map((i) => i.code)).toContain('window_too_short');
  });

  it('rejects a window that ends before it starts', async () => {
    const sp = job.setPoints?.[0] ?? (await call('GET', `/jobs/${job.id}`)).body.setPoints[0];
    const res = await call('PUT', `/jobs/${job.id}/set-points/${sp.id}/window`, { start: '2026-12-03T12:00:00', end: '2026-12-03T11:00:00' });
    expect(res.status).toBe(400);
  });
});

describe('errors', () => {
  it('returns 404 for unknown jobs and routes', async () => {
    expect((await call('GET', '/jobs/job-00000000')).status).toBe(404);
    expect((await call('GET', '/nothing')).status).toBe(404);
  });
});

describe('recording duration: 3 or 4 hours', () => {
  it('sets the window end from the start, and moves it when the job changes to 4 h', async () => {
    const ref = (await call('POST', '/references', { name: 'AccuMac', serialNo: 'S-4h', certificateNo: 'C', dueDate: '2027-01-27', importFormat: 'accumac-txt' })).body;
    const job = await clearSetPoints((await call('POST', '/jobs', { customer: { name: 'MSD' }, equipment: { name: 'Drying Oven' } })).body);
    const sp = (await call('POST', `/jobs/${job.id}/set-points`, { setpoint: '105', tolerance: '2', referenceId: ref.id })).body;
    const up = await call('POST', `/jobs/${job.id}/set-points/${sp.id}/file`, await fileForm('file', '261203 105 deg.txt'));
    expect(up.body.setPoint.window.start).toBe('2026-12-03T20:51:48'); // most stable 3 h
    // The (start) note; end = closest reading to start + 3 h.
    const noted = await call('PUT', `/jobs/${job.id}/set-points/${sp.id}/window`, { start: '2026-12-03T18:00:29' });
    expect(noted.body.window).toEqual({ start: '2026-12-03T18:00:29', end: '2026-12-03T21:01:53' });

    const later = await call('PUT', `/jobs/${job.id}/set-points/${sp.id}/window`, { start: '2026-12-03T18:10:34' });
    expect(later.body.window).toEqual({ start: '2026-12-03T18:10:34', end: '2026-12-03T21:11:58' });

    const four = await call('PUT', `/jobs/${job.id}`, { ...job, recordingHours: 4 });
    expect(four.body.recordingHours).toBe(4);
    const moved = four.body.setPoints[0].window;
    expect(moved.start).toBe('2026-12-03T18:10:34');
    expect(moved.end).toBe('2026-12-03T22:12:24');

    const results = (await call('GET', `/jobs/${job.id}/set-points/${sp.id}/results`)).body;
    expect(results.readingCount).toBe(25);
    const text = (await call('GET', `/jobs/${job.id}/report-text`)).body;
    expect(text.methodParagraphs[2]).toContain('for 4 hours');
  });

  it('clears a window that no longer fits when the job changes to 4 h, and fills it again at 3 h', async () => {
    const ref = (await call('POST', '/references', { name: 'testo', serialNo: 'S-4h-b', certificateNo: 'C', dueDate: '2027-01-27', importFormat: 'testo440-csv', channel: '°C TC [498]' })).body;
    const job = await clearSetPoints((await call('POST', '/jobs', { customer: { name: 'MSD' }, equipment: { name: 'Drying Oven' } })).body);
    const sp = (await call('POST', `/jobs/${job.id}/set-points`, { setpoint: '300', tolerance: '6', referenceId: ref.id })).body;
    await call('POST', `/jobs/${job.id}/set-points/${sp.id}/file`, await fileForm('file', '261204 300 deg.csv'));

    // No 4 h window fits: the last reading is 14:49:12.
    const four = await call('PUT', `/jobs/${job.id}`, { ...job, recordingHours: 4 });
    expect(four.body.setPoints[0].window).toBe(null);
    const readings = (await call('GET', `/jobs/${job.id}/set-points/${sp.id}/readings`)).body;
    expect(readings.autoStart.start).toBe(null);
    expect(readings.autoStart.issues[0].code).toBe('stable_start_not_found');

    const three = await call('PUT', `/jobs/${job.id}`, { ...job, recordingHours: 3 });
    expect(three.body.setPoints[0].window).toEqual({ start: '2026-12-04T11:49:12', end: '2026-12-04T14:49:12' });
    expect(three.body.setPoints[0].windowSource).toBe('stable');
  });

  it('accepts any length from above 0 up to 48 hours (user decision 28 Dec 2026)', async () => {
    const five = await call('POST', '/jobs', { customer: { name: 'MSD' }, equipment: { name: 'Drying Oven' }, recordingHours: 5 });
    expect(five.status).toBe(201);
    expect(five.body.recordingHours).toBe(5);
    for (const bad of [0, -1, 49, 'abc']) {
      const res = await call('POST', '/jobs', { customer: { name: 'MSD' }, equipment: { name: 'Drying Oven' }, recordingHours: bad });
      expect(res.status).toBe(400);
    }
  });
});

describe('automatic start of the recording window', () => {
  it('starts at the stable point by default, offers the (start) note, and records the engineer\'s own choice', async () => {
    const ref = (await call('POST', '/references', { name: 'AccuMac', serialNo: 'S-auto', certificateNo: 'C', dueDate: '2027-01-27', importFormat: 'accumac-txt' })).body;
    const job = await clearSetPoints((await call('POST', '/jobs', { customer: { name: 'MSD' }, equipment: { name: 'Drying Oven' } })).body);
    const sp = (await call('POST', `/jobs/${job.id}/set-points`, { setpoint: '50', tolerance: '2', referenceId: ref.id })).body;
    const up = await call('POST', `/jobs/${job.id}/set-points/${sp.id}/file`, await fileForm('file', '261203 50 deg.txt'));
    expect(up.body.setPoint.window.start).toBe('2026-12-03T11:27:13');
    expect(up.body.setPoint.windowSource).toBe('stable');

    const readings = (await call('GET', `/jobs/${job.id}/set-points/${sp.id}/readings`)).body;
    expect(readings.autoStart).toMatchObject({ stable: '2026-12-03T11:27:13', note: '2026-12-03T11:37:14', start: '2026-12-03T11:27:13', source: 'stable' });

    const noted = await call('PUT', `/jobs/${job.id}/set-points/${sp.id}/window`, { start: '2026-12-03T11:37:14' });
    expect(noted.body.windowSource).toBe('marker');
    const own = await call('PUT', `/jobs/${job.id}/set-points/${sp.id}/window`, { start: '2026-12-03T11:47:14' });
    expect(own.body.windowSource).toBe('engineer');
  });

  it('leaves the start to the engineer when the typed readings are too short', async () => {
    const ref = (await call('POST', '/references', { name: 'Manual', serialNo: 'S-man', certificateNo: 'C', dueDate: '2027-01-27', importFormat: 'manual' })).body;
    const job = await clearSetPoints((await call('POST', '/jobs', { customer: { name: 'MSD' }, equipment: { name: 'Drying Oven' } })).body);
    const sp = (await call('POST', `/jobs/${job.id}/set-points`, { setpoint: '50', tolerance: '2', referenceId: ref.id })).body;
    const rows = [['10:00:00', '48.0'], ['10:10:00', '49.9'], ['10:20:00', '50.0'], ['10:30:00', '50.0']].map(([time, value]) => ({ time, value }));
    const res = await call('PUT', `/jobs/${job.id}/set-points/${sp.id}/manual`, { recordingDate: '2026-12-01', rows });
    expect(res.body.setPoint.window).toBe(null);
    const results = (await call('GET', `/jobs/${job.id}/set-points/${sp.id}/results`)).body;
    expect(results.ready).toBe(false);
  });

  it('prefers a window where every reading is within tolerance', async () => {
    const ref = (await call('POST', '/references', { name: 'Manual', serialNo: 'S-move', certificateNo: 'C', dueDate: '2027-01-27', importFormat: 'manual' })).body;
    const job = await clearSetPoints((await call('POST', '/jobs', { customer: { name: 'MSD' }, equipment: { name: 'Drying Oven' } })).body);
    const sp = (await call('POST', `/jobs/${job.id}/set-points`, { setpoint: '50', tolerance: '2', referenceId: ref.id })).body;
    const values = ['40.0', '51.95', '52.05', ...Array.from({ length: 22 }, (_, i) => (i % 2 ? '51.8' : '51.9'))];
    const rows = values.map((value, i) => ({ time: `${String(10 + Math.floor(i / 6)).padStart(2, '0')}:${String((i % 6) * 10).padStart(2, '0')}:00`, value }));
    const res = await call('PUT', `/jobs/${job.id}/set-points/${sp.id}/manual`, { recordingDate: '2026-12-01', rows });
    expect(res.body.setPoint.window.start).toBe('2026-12-01T10:30:00');
    expect(res.body.setPoint.windowSource).toBe('stable');
    const results = (await call('GET', `/jobs/${job.id}/set-points/${sp.id}/results`)).body;
    expect(results.readingsOutsideTolerance).toBe(0);

  });
});

describe('new drying oven jobs start with the Performance Check set points', () => {
  it('adds 50 ± 2, 105 ± 2 and 300 ± 6, with the reference used last time for each', async () => {
    const accu = (await call('POST', '/references', { name: 'AccuMac', serialNo: 'S-def-a', certificateNo: 'C', dueDate: '2027-01-27', importFormat: 'accumac-txt' })).body;
    const tc = (await call('POST', '/references', { name: 'Thermocouple', serialNo: 'S-def-t', certificateNo: 'C', dueDate: '2027-01-27', importFormat: 'testo440-csv' })).body;
    const first = await clearSetPoints((await call('POST', '/jobs', { customer: { name: 'MSD' }, equipment: { name: 'Drying Oven' } })).body);
    await call('POST', `/jobs/${first.id}/set-points`, { setpoint: '50', tolerance: '2', referenceId: accu.id });
    await call('POST', `/jobs/${first.id}/set-points`, { setpoint: '300', tolerance: '6', referenceId: tc.id });

    const job = (await call('POST', '/jobs', { customer: { name: 'MSD' }, equipment: { name: 'Drying Oven' } })).body;
    expect(job.setPoints.map((sp) => [sp.setpoint, sp.tolerance])).toEqual([['50', '2'], ['105', '2'], ['300', '6']]);
    const ref = Object.fromEntries(job.setPoints.map((sp) => [sp.setpoint, sp.referenceId]));
    expect(ref['50']).toBe(accu.id);
    expect(ref['300']).toBe(tc.id);
  });

  it('leaves the reference to choose when it is not known, and asks for it before data', async () => {
    const job = (await call('POST', '/jobs', { customer: { name: 'MSD' }, equipment: { name: 'Drying Oven' } })).body;
    const sp = job.setPoints.find((s) => s.setpoint === '105');
    if (sp.referenceId === null) {
      const res = await call('PUT', `/jobs/${job.id}/set-points/${sp.id}/manual`, { recordingDate: '2026-12-01', rows: [{ time: '10:00:00', value: '105' }] });
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/Choose the reference instrument/);
      const results = (await call('GET', `/jobs/${job.id}/results`)).body;
      expect(results.setPoints.find((r) => r.setPointId === sp.id).reason).toMatch(/reference instrument/);
    }
    // A reference can then be chosen.
    const accu = (await call('POST', '/references', { name: 'AccuMac', serialNo: 'S-def-b', certificateNo: 'C', dueDate: '2027-01-27', importFormat: 'accumac-txt' })).body;
    const put = await call('PUT', `/jobs/${job.id}/set-points/${sp.id}`, { setpoint: '105', tolerance: '2', referenceId: accu.id });
    expect(put.body.referenceId).toBe(accu.id);
  });
});
