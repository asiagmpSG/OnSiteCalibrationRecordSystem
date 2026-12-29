/**
 * Calls to the server API. Every function returns the parsed JSON,
 * or throws an Error with the server's message.
 */

const TIMEOUT_MS = 30_000;
const cache = new Map(); // see cached() below
// Last answer of each page load (GET), so a page opened again can show it at once while it refreshes.
const last = new Map();
const CACHE_MS = 60_000;

/**
 * One call to the server. Never waits forever: after 30 s it gives up with a message.
 * A page load (GET) that fails because the connection dropped is tried once more by itself,
 * so a hiccup doesn't leave the page stuck on "Loading…" (speed fix, 29 Dec 2026).
 */
async function request(method, url, body, retried = false) {
  const isForm = body instanceof FormData;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let res;
  try {
    res = await fetch(`/api${url}`, {
      method,
      headers: body && !isForm ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    if (method === 'GET' && !retried) return request(method, url, body, true);
    throw new Error(err.name === 'AbortError' ? 'The server took too long to answer. Please try again.' : 'Could not reach the server. Check the connection and try again.');
  } finally {
    clearTimeout(timer);
  }
  // Server or database briefly unavailable: try a page load once more.
  if (method === 'GET' && !retried && (res.status === 502 || res.status === 503 || res.status === 504)) return request(method, url, body, true);
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  // Logged out (session ended): the app shows the login page again.
  if (res.status === 401) cache.clear();
  if (res.status === 401 && url !== '/login' && url !== '/me') window.dispatchEvent(new Event('agmp:logged-out'));
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  if (method === 'GET') last.set(url, data);
  return data;
}

/**
 * Lists that rarely change (equipment types, reference instruments, equipment, employees) are kept
 * for a minute, so moving around the app doesn't fetch them again each time. Any change (a save,
 * an upload, a delete) clears them, so the next page gets fresh ones.
 */
function cached(url) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.promise;
  const promise = request('GET', url).catch((err) => { cache.delete(url); throw err; });
  cache.set(url, { at: Date.now(), promise });
  return promise;
}
function changing(method, url, body) {
  cache.clear();
  return request(method, url, body);
}

function fileForm(field, file, extra = {}) {
  const form = new FormData();
  form.append(field, file);
  for (const [key, value] of Object.entries(extra)) {
    if (value) form.append(key, value);
  }
  return form;
}

export const api = {
  /** What the server last answered for this address (e.g. '/jobs'), or undefined. Shown at once, then refreshed. */
  last: (url) => last.get(url),

  me: () => cached('/me'),
  login: (login, password) => changing('POST', '/login', { login, password }),
  logout: () => changing('POST', '/logout'),

  profiles: () => cached('/profiles'),
  importFormats: () => request('GET', '/import-formats'),

  listEquipment: () => cached('/equipment'),
  createEquipment: (data) => changing('POST', '/equipment', data),
  updateEquipment: (id, data) => changing('PUT', `/equipment/${id}`, data),

  listEmployees: () => cached('/employees'),
  createEmployee: (data) => changing('POST', '/employees', data),
  updateEmployee: (id, data) => changing('PUT', `/employees/${id}`, data),
  uploadSignature: (id, file) => changing('POST', `/employees/${id}/signature`, fileForm('image', file)),
  signatureUrl: (employee) => `/api/employees/${employee.id}/signatures/${encodeURIComponent(employee.signature.storedName)}`,

  listReferences: () => cached('/references'),
  createReference: (data) => changing('POST', '/references', data),
  updateReference: (id, data) => changing('PUT', `/references/${id}`, data),
  uploadCertificateImage: (id, file) => changing('POST', `/references/${id}/images`, fileForm('image', file)),
  removeCertificateImage: (id, storedName) => changing('DELETE', `/references/${id}/images/${encodeURIComponent(storedName)}`),
  certificateImageUrl: (id, storedName) => `/api/references/${id}/images/${encodeURIComponent(storedName)}`,

  listJobs: () => request('GET', '/jobs'),
  getJob: (id) => request('GET', `/jobs/${id}`),
  createJob: (data) => changing('POST', '/jobs', data),
  updateJob: (id, data) => changing('PUT', `/jobs/${id}`, data),
  reportUrl: (id) => `/api/jobs/${id}/report`,
  // Service report (one per job)
  getServiceReport: (jobId) => request('GET', `/jobs/${jobId}/service-report`),
  saveServiceReport: (jobId, body) => changing('PUT', `/jobs/${jobId}/service-report`, body),
  addServicePhoto: (jobId, file) => changing('POST', `/jobs/${jobId}/service-report/images`, fileForm('file', file)),
  servicePhotoUrl: (jobId, imgId) => `/api/jobs/${jobId}/service-report/images/${imgId}`,
  signServiceReport: (jobId, password) => changing('POST', `/jobs/${jobId}/service-report/signature`, { password }),
  unsignServiceReport: (jobId) => changing('DELETE', `/jobs/${jobId}/service-report/signature`),
  reportText: (id) => request('GET', `/jobs/${id}/report-text`),
  // PM checklist (before calibration; equipment types that have one)
  getPm: (jobId) => request('GET', `/jobs/${jobId}/pm`),
  savePm: (jobId, body) => changing('PUT', `/jobs/${jobId}/pm`, body),
  signPm: (jobId, password) => changing('POST', `/jobs/${jobId}/pm/signature`, { password }),
  unsignPm: (jobId) => changing('DELETE', `/jobs/${jobId}/pm/signature`),
  pmReportUrl: (jobId) => `/api/jobs/${jobId}/pm/report`,

  addSetPoint: (jobId, data) => changing('POST', `/jobs/${jobId}/set-points`, data),
  updateSetPoint: (jobId, spId, data) => changing('PUT', `/jobs/${jobId}/set-points/${spId}`, data),
  deleteSetPoint: (jobId, spId) => changing('DELETE', `/jobs/${jobId}/set-points/${spId}`),
  uploadDataFile: (jobId, spId, file, recordingDate) =>
    changing('POST', `/jobs/${jobId}/set-points/${spId}/file`, fileForm('file', file, { recordingDate })),
  saveManualReadings: (jobId, spId, recordingDate, rows) =>
    changing('PUT', `/jobs/${jobId}/set-points/${spId}/manual`, { recordingDate, rows }),
  // Water baths: reference + display readings at fixed minutes
  saveFurnaceReadings: (jobId, rows, comments) => changing('PUT', `/jobs/${jobId}/single-readings`, { rows, comments }),
  saveBathReadings: (jobId, spId, rows) => changing('PUT', `/jobs/${jobId}/set-points/${spId}/pairs`, { rows }),
  getReadings: (jobId, spId) => request('GET', `/jobs/${jobId}/set-points/${spId}/readings`),
  setWindow: (jobId, spId, start, end) => changing('PUT', `/jobs/${jobId}/set-points/${spId}/window`, { start, end }),
  getResults: (jobId, spId) => request('GET', `/jobs/${jobId}/set-points/${spId}/results`),
  getJobResults: (jobId) => request('GET', `/jobs/${jobId}/results`),
};
