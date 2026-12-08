import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.js';
import { defaultMethodText } from '../src/modules/reports/report-data.js';
import { dryingOven } from '../src/profiles/drying-oven.js';

/** The printable report for job DOK55, built through the API on a temporary data folder. */

const fixture = (name) => fileURLToPath(new URL(`./fixtures/dok55/${name}`, import.meta.url));

let dataDir;
let server;
let base;
let jobId;

async function call(method, url, body) {
  const isForm = body instanceof FormData;
  const res = await fetch(`${base}${url}`, {
    method,
    headers: body && !isForm ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  });
  return res.status === 204 ? null : res.json();
}

/** New jobs start with the profile's default set points; tests that add their own start empty. */
async function clearSetPoints(job) {
  for (const sp of job.setPoints) await call('DELETE', `/jobs/${job.id}/set-points/${sp.id}`);
  return { ...job, setPoints: [] };
}

async function form(field, name) {
  const f = new FormData();
  f.append(field, new Blob([await readFile(fixture(name))], { type: name.endsWith('.jpeg') ? 'image/jpeg' : 'text/plain' }), path.basename(name));
  return f;
}

beforeAll(async () => {
  dataDir = await mkdtemp(path.join(tmpdir(), 'agmp-report-'));
  server = createApp({ dataDir }).listen(0);
  base = `http://localhost:${server.address().port}/api`;

  const accumac = await call('POST', '/references', { name: 'AccuMac Precision Thermometer with Digital Indicator (handheld)', serialNo: '10130188/20071', certificateNo: 'CS260432', dueDate: '2027-01-27', importFormat: 'accumac-txt', methodLabel: 'Reference RTD' });
  await call('POST', `/references/${accumac.id}/images`, await form('image', 'certificates/CS260432-page1.jpeg'));
  await call('POST', `/references/${accumac.id}/images`, await form('image', 'certificates/CS260432-page2.jpeg'));
  const tc = await call('POST', '/references', { name: 'Thermometer with Thermocouple', serialNo: 'VP91278/81221498', certificateNo: 'CR-260518-02', dueDate: '2027-05-18', importFormat: 'testo440-csv', channel: '°C TC [498]', methodLabel: 'thermocouple sensor' });
  await call('POST', `/references/${tc.id}/images`, await form('image', 'certificates/CR-260518-02-page1.jpeg'));
  await call('POST', `/references/${tc.id}/images`, await form('image', 'certificates/CR-260518-02-page2.jpeg'));

  const job = await call('POST', '/jobs', {
    reportNo: '1233984', jobNo: '670',
    customer: { name: 'MSD International GmBH (Singapore Branch)', addressLines: ['50 Tuas West Drive', 'Singapore 638408'] },
    equipment: { name: 'Drying Oven', tag: 'DOK55', manufacturer: 'Thermo Scientific', serialNo: '42809961' },
    calibrationDate: '2026-12-04', recalibrationDate: '2027-12-03', engineer: 'Hamuthesh', approvingOfficer: 'Poh Zi Xing',
  });
  jobId = job.id;
  await clearSetPoints(job);
  const sp50 = await call('POST', `/jobs/${jobId}/set-points`, { setpoint: '50', tolerance: '2', referenceId: accumac.id });
  const sp105 = await call('POST', `/jobs/${jobId}/set-points`, { setpoint: '105', tolerance: '2', referenceId: accumac.id });
  const sp300 = await call('POST', `/jobs/${jobId}/set-points`, { setpoint: '300', tolerance: '6', referenceId: tc.id });
  await call('POST', `/jobs/${jobId}/set-points/${sp50.id}/file`, await form('file', '261203 50 deg.txt'));
  await call('POST', `/jobs/${jobId}/set-points/${sp105.id}/file`, await form('file', '261203 105 deg.txt'));
  await call('POST', `/jobs/${jobId}/set-points/${sp300.id}/file`, await form('file', '261204 300 deg.csv'));
  // The windows of the issued DOK55 report (the engineer's (start) notes for 50 and 105 °C).
  await call('PUT', `/jobs/${jobId}/set-points/${sp50.id}/window`, { start: '2026-12-03T11:37:14' });
  await call('PUT', `/jobs/${jobId}/set-points/${sp105.id}/window`, { start: '2026-12-03T18:00:29' });
  await call('PUT', `/jobs/${jobId}/set-points/${sp300.id}/window`, { start: '2026-12-04T11:39:12', end: '2026-12-04T14:39:12' });
});

afterAll(async () => {
  server.close();
  await rm(dataDir, { recursive: true, force: true });
});

describe('DOK55 report page', () => {
  let html;
  beforeAll(async () => {
    const res = await fetch(`${base}/jobs/${jobId}/report`);
    expect(res.headers.get('content-type')).toMatch(/text\/html/);
    // Non-breaking spaces keep "± 2" together; compare with ordinary spaces.
    html = (await res.text()).replace(/\u00a0/g, ' ');
  });

  it('has 9 pages like the issued report: cover, results, 4 certificate pages, 3 data tables', () => {
    expect((html.match(/<section class="sheet">/g) ?? []).length).toBe(9);
    expect(html).toContain('Page 1 of 9');
    expect(html).toContain('Page 9 of 9');
    expect((html.match(/class="cert"/g) ?? []).length).toBe(4);
  });

  it('shows the cover details', () => {
    expect(html).toContain('1233984');
    expect(html).toContain('Drying Oven (DOK55)');
    expect(html).toContain('(+50/ +105/ +300) °C');
    expect(html).not.toContain('˚');
    expect(html).toContain('04 Dec 2026');
    expect(html).toContain('03 Dec 2027');
  });

  it('shows the results tables with the report values', () => {
    for (const v of ['49.88', '49.85', '49.87', '105.18', '105.11', '105.15', '303.3', '302.4', '303.1']) {
      expect(html).toContain(`<td>${v}</td>`);
    }
  });

  it('titles each data table with its window', () => {
    expect(html).toContain('Set Point 50°C (03 Dec 2026 11:37 hrs to 14:37 hrs)');
    expect(html).toContain('Set Point 105°C (03 Dec 2026 18:00 hrs to 21:01 hrs)');
    expect(html).toContain('Set Point 300°C (04 Dec 2026 11:39 hrs to 14:39 hrs)');
  });

  it('highlights only readings equal to the minimum or maximum', () => {
    // 50 °C: 49.88 x3 + 49.85 x1; 105 °C: 105.11 x1 + 105.18 x1; 300 °C: 302.4 x1 + 303.3 x5
    expect((html.match(/class="hl"/g) ?? []).length).toBe(4 + 2 + 6);
  });

  it('prints the method text in the exact DOK55 wording', () => {
    expect(html).toContain('This is an on-site calibration between Reference RTD, thermocouple sensor and Drying Oven.');
    expect(html).toContain('The acceptance criteria of the calibration is the deviation between reference equipment reading and that of the Drying Oven should be within ± 2, ± 2, ± 6 °C respectively.');
    expect(html).toContain('The calibration by comparison method was carried at 3 different temperature set points, namely +50°C, +105°C and +300°C for 3 hours. These 3 calibration temperature set points were defined by MSD.');
  });

  it('prints the results text in the exact DOK55 wording, as every reading is within tolerance', () => {
    expect(html).toContain('The results of the comparison between Reference Equipment and oven sensor values are within ± 2, ± 2 and ± 6 °C respectively (acceptance temperature deviation). The correction of reference equipment has been applied.');
  });

  it('keeps the DOK55 cover rows, nothing added', () => {
    const labels = [...html.matchAll(/<td class="label">([^<]+)<\/td>/g)].map((m) => m[1]);
    expect(labels).toEqual(['Subject', 'Manufacturer', 'Serial Number', 'Calibration Point', 'Calibration Date', 'Recalibration Date']);
  });

  it('lists warnings on screen only', () => {
    expect(html).toContain('class="screen-only"');
    expect(html).toContain('24 measured points');
  });
});

describe('report safety and defaults', () => {
  it('escapes text typed into the job', async () => {
    const job = await call('POST', '/jobs', { customer: { name: '<script>alert(1)</script>' }, equipment: { name: 'Oven & Co' } });
    const html = await (await fetch(`${base}/jobs/${job.id}/report`)).text();
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('Oven &amp; Co');
  });

  it('generates method text from the set points', () => {
    const text = defaultMethodText({
      equipment: { name: 'Drying Oven' },
      setPoints: [{ setpoint: '50', tolerance: '2' }, { setpoint: '300', tolerance: '6' }],
    }, dryingOven);
    expect(text[0]).toBe('This is an on-site calibration between the reference equipment and the Drying Oven.');
    expect(text[1]).toBe('The acceptance criteria of the calibration is the deviation between reference equipment reading and that of the Drying Oven should be within ± 2, ± 6 °C respectively.');
    expect(text[2]).toBe('The calibration by comparison method was carried at 2 different temperature set points, namely +50°C and +300°C for 3 hours. These 2 calibration temperature set points were defined by MSD.');
  });

  it('serves the logo', async () => {
    const res = await fetch(`${base}/assets/agmp-logo.png`);
    expect(res.headers.get('content-type')).toBe('image/png');
  });

  it('returns 404 for an unknown job', async () => {
    expect((await fetch(`${base}/jobs/job-00000000/report`)).status).toBe(404);
  });
});
