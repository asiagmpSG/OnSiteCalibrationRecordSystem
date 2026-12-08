import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';

// A 1×1 PNG, standing in for a scanned signature.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

let server;
let base;
let dataDir;

beforeAll(async () => {
  dataDir = await mkdtemp(path.join(os.tmpdir(), 'agmp-emp-'));
  const app = createApp({ dataDir });
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}/api`;
});
afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  await rm(dataDir, { recursive: true, force: true });
});

async function call(method, url, body) {
  const isForm = body instanceof FormData;
  const res = await fetch(`${base}${url}`, {
    method,
    headers: body && !isForm ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : text };
}
const signatureForm = () => {
  const form = new FormData();
  form.append('image', new Blob([PNG], { type: 'image/png' }), 'signature.png');
  return form;
};

describe('employees and signing', () => {
  let engineer;
  let officer;
  let job;

  it('adds employees with their name on report and a signature image', async () => {
    engineer = (await call('POST', '/employees', { name: 'Aung Kaung Khant', reportName: 'Aung Kaung Khant' })).body;
    officer = (await call('POST', '/employees', { name: 'Hubert Tan', reportName: 'Hubert' })).body;
    const up = await call('POST', `/employees/${engineer.id}/signature`, signatureForm());
    expect(up.status).toBe(201);
    expect(up.body.signature.originalName).toBe('signature.png');
    const img = await fetch(`${base}/employees/${engineer.id}/signatures/${encodeURIComponent(up.body.signature.storedName)}`);
    expect(Buffer.from(await img.arrayBuffer()).equals(PNG)).toBe(true);
    expect((await call('POST', '/employees', { name: 'No report name' })).status).toBe(400);
  });

  it('prints the chosen employees\' names on report', async () => {
    job = (await call('POST', '/jobs', { customer: { name: 'MSD' }, equipment: { name: 'Drying Oven' }, engineerId: engineer.id, approvingOfficerId: officer.id })).body;
    expect(job.engineer).toBe('Aung Kaung Khant');
    expect(job.approvingOfficer).toBe('Hubert');
    expect((await call('POST', '/jobs', { customer: { name: 'MSD' }, equipment: { name: 'Drying Oven' }, engineerId: 'emp-00000000' })).status).toBe(400);
  });

  it('shows "Click to sign" boxes on screen only, and signs', async () => {
    let html = (await call('GET', `/jobs/${job.id}/report`)).body;
    expect(html).toContain('class="screen-only sign-box" data-sign="engineer">');
    expect(html).toContain('<b>Click to sign</b><span>Aung Kaung Khant</span>');
    expect(html).toContain('Hubert Tan has no signature image yet');

    expect((await call('POST', `/jobs/${job.id}/signatures/approvingOfficer`)).status).toBe(400);
    const signed = await call('POST', `/jobs/${job.id}/signatures/engineer`);
    expect(signed.body.signatures.engineer.employeeId).toBe(engineer.id);

    const listed = (await call('GET', '/jobs')).body.find((j) => j.id === job.id);
    expect(listed.signed).toEqual({ engineer: true, approvingOfficer: false });
    expect(listed).toHaveProperty('equipmentId');
    expect(listed).toHaveProperty('recalibrationDate');
    html = (await call('GET', `/jobs/${job.id}/report`)).body;
    expect(html).toMatch(/<img class="sig" src="\/api\/employees\/emp-[\w-]+\/signatures\/[^"]+"/);
    expect(html).not.toContain('<b>Click to sign</b><span>Aung Kaung Khant</span>');
  });

  it('clears a signature when the job gets a different engineer, and can be removed', async () => {
    const other = (await call('POST', '/employees', { name: 'Other', reportName: 'Other Person' })).body;
    const changed = (await call('PUT', `/jobs/${job.id}`, { ...job, engineerId: other.id })).body;
    expect(changed.signatures.engineer).toBeUndefined();
    await call('PUT', `/jobs/${job.id}`, { ...job, engineerId: engineer.id });
    await call('POST', `/jobs/${job.id}/signatures/engineer`);
    const removed = (await call('DELETE', `/jobs/${job.id}/signatures/engineer`)).body;
    expect(removed.signatures.engineer).toBeUndefined();
  });

  it('edits an employee: unsigned reports print the new name, signed ones keep theirs', async () => {
    const edited = (await call('PUT', `/employees/${officer.id}`, { name: 'Hubert Tan', reportName: 'Hubert T.' })).body;
    expect(edited.reportName).toBe('Hubert T.');
    let html = (await call('GET', `/jobs/${job.id}/report`)).body;
    expect(html).toContain('<div class="name">Hubert T.</div>');

    await call('POST', `/jobs/${job.id}/signatures/engineer`);
    await call('PUT', `/employees/${engineer.id}`, { name: 'Aung Kaung Khant', reportName: 'A. K. Khant' });
    html = (await call('GET', `/jobs/${job.id}/report`)).body;
    expect(html).toContain('<div class="name">Aung Kaung Khant</div>');
    expect(html).not.toContain('A. K. Khant');
  });
});
