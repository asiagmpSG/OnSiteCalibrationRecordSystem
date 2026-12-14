import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { calculatePoint } from '@agmp/calc-engine';
import { parseTesto440Csv } from '../src/modules/import/adapters/testo440-csv.js';
import { dateFromFilename } from '../src/modules/import/adapters/index.js';
import { createApp } from '../src/app.js';

/**
 * testo 440 export from Apr 2026 ("20260410_140406_log.csv"):
 * dates written "04/10/2026" (slashes, 4-digit year, month first = 10 Apr 2026).
 * Expected values: the Mean/Max/Min the instrument printed in the same file.
 */

const FILE = '20260410_140406_log.csv';
const fixturePath = fileURLToPath(new URL(`./fixtures/testo-2026-04-10/${FILE}`, import.meta.url));

describe('testo 440 export with 4-digit years', () => {
  let text;
  beforeAll(async () => { text = await readFile(fixturePath, 'utf8'); });

  it('reads all 20 rows with no errors', () => {
    const parsed = parseTesto440Csv(text, { dateFormat: 'MM-DD-YY' });
    expect(parsed.readings).toHaveLength(20);
    expect(parsed.issues).toEqual([]);
    expect(parsed.readings[0]).toMatchObject({ timestamp: '2026-04-10T10:50:01', value: '303.1', channel: '°C TC [498]' });
    expect(parsed.readings.at(-1).timestamp).toBe('2026-04-10T14:00:01');
  });

  it('matches the Mean/Max/Min printed by the instrument over the whole recording', () => {
    const parsed = parseTesto440Csv(text, { dateFormat: 'MM-DD-YY' });
    const res = calculatePoint(parsed.readings, {
      window: { start: '2026-04-10T10:50:01', end: '2026-04-10T14:00:01' },
      setpoint: 300,
      decimals: 'source',
    });
    expect(res.rounded).toEqual({ max: '306.1', min: '303.1', mean: '305.1' });
    expect(parsed.metadata.instrumentSummary['°C TC [498]']).toEqual({ mean: '305.1', max: '306.1', min: '303.1' });
  });

  it('reads the same file as 4 Oct when set to day first', () => {
    const parsed = parseTesto440Csv(text, { dateFormat: 'DD-MM-YY' });
    expect(parsed.readings[0].timestamp).toBe('2026-10-04T10:50:01');
  });
});

describe('dates in file names', () => {
  it('reads YYYYMMDD and YYMMDD', () => {
    expect(dateFromFilename('20260410_140406_log.csv')).toBe('2026-04-10');
    expect(dateFromFilename('261203 50 deg.txt')).toBe('2026-12-03');
    expect(dateFromFilename('261204 300 deg.csv')).toBe('2026-12-04');
  });
  it('ignores names without a date at the start', () => {
    expect(dateFromFilename('cool_data.txt')).toBeNull();
    expect(dateFromFilename('2026041_x.csv')).toBeNull();
    expect(dateFromFilename('123456789.csv')).toBeNull();
  });
});

// Needs the whole API (a database): switched off until a test database is set up (14 Dec 2026).
describe.skip('warning when the file name date does not match the file', () => {
  let dataDir;
  let server;
  let base;

  beforeAll(async () => {
    dataDir = await mkdtemp(path.join(tmpdir(), 'agmp-dates-'));
    server = createApp({ dataDir }).listen(0);
    base = `http://localhost:${server.address().port}/api`;
  });
  afterAll(async () => {
    server.close();
    await rm(dataDir, { recursive: true, force: true });
  });

  async function importWith(dateFormat) {
    const post = (url, body) => fetch(`${base}${url}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
    const ref = await post('/references', { name: 'TC', serialNo: `S-${dateFormat}`, certificateNo: 'C', dueDate: '2027-01-01', importFormat: 'testo440-csv', dateFormat });
    const job = await post('/jobs', { customer: { name: 'Test' }, equipment: { name: 'Drying Oven' } });
    const sp = await post(`/jobs/${job.id}/set-points`, { setpoint: '300', tolerance: '6', referenceId: ref.id });
    const form = new FormData();
    form.append('file', new Blob([await readFile(fixturePath)]), FILE);
    const res = await fetch(`${base}/jobs/${job.id}/set-points/${sp.id}/file`, { method: 'POST', body: form });
    return (await res.json()).import.issues.map((i) => i.code);
  }

  it('is silent when the order is right', async () => {
    expect(await importWith('MM-DD-YY')).not.toContain('date_differs_from_filename');
  });

  it('warns when the order is wrong', async () => {
    expect(await importWith('DD-MM-YY')).toContain('date_differs_from_filename');
  });
});
