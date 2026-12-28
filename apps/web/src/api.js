/**
 * Calls to the server API. Every function returns the parsed JSON,
 * or throws an Error with the server's message.
 */

async function request(method, url, body) {
  const isForm = body instanceof FormData;
  const res = await fetch(`/api${url}`, {
    method,
    headers: body && !isForm ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  // Logged out (session ended): the app shows the login page again.
  if (res.status === 401 && url !== '/login' && url !== '/me') window.dispatchEvent(new Event('agmp:logged-out'));
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data;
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
  me: () => request('GET', '/me'),
  login: (login, password) => request('POST', '/login', { login, password }),
  logout: () => request('POST', '/logout'),

  profiles: () => request('GET', '/profiles'),
  importFormats: () => request('GET', '/import-formats'),

  listEquipment: () => request('GET', '/equipment'),
  createEquipment: (data) => request('POST', '/equipment', data),
  updateEquipment: (id, data) => request('PUT', `/equipment/${id}`, data),

  listEmployees: () => request('GET', '/employees'),
  createEmployee: (data) => request('POST', '/employees', data),
  updateEmployee: (id, data) => request('PUT', `/employees/${id}`, data),
  uploadSignature: (id, file) => request('POST', `/employees/${id}/signature`, fileForm('image', file)),
  signatureUrl: (employee) => `/api/employees/${employee.id}/signatures/${encodeURIComponent(employee.signature.storedName)}`,

  listReferences: () => request('GET', '/references'),
  createReference: (data) => request('POST', '/references', data),
  updateReference: (id, data) => request('PUT', `/references/${id}`, data),
  uploadCertificateImage: (id, file) => request('POST', `/references/${id}/images`, fileForm('image', file)),
  removeCertificateImage: (id, storedName) => request('DELETE', `/references/${id}/images/${encodeURIComponent(storedName)}`),
  certificateImageUrl: (id, storedName) => `/api/references/${id}/images/${encodeURIComponent(storedName)}`,

  listJobs: () => request('GET', '/jobs'),
  getJob: (id) => request('GET', `/jobs/${id}`),
  createJob: (data) => request('POST', '/jobs', data),
  updateJob: (id, data) => request('PUT', `/jobs/${id}`, data),
  reportUrl: (id) => `/api/jobs/${id}/report`,
  // Service report (one per job)
  getServiceReport: (jobId) => request('GET', `/jobs/${jobId}/service-report`),
  saveServiceReport: (jobId, body) => request('PUT', `/jobs/${jobId}/service-report`, body),
  addServicePhoto: (jobId, file) => request('POST', `/jobs/${jobId}/service-report/images`, fileForm('file', file)),
  servicePhotoUrl: (jobId, imgId) => `/api/jobs/${jobId}/service-report/images/${imgId}`,
  signServiceReport: (jobId, password) => request('POST', `/jobs/${jobId}/service-report/signature`, { password }),
  unsignServiceReport: (jobId) => request('DELETE', `/jobs/${jobId}/service-report/signature`),
  reportText: (id) => request('GET', `/jobs/${id}/report-text`),
  // PM checklist (before calibration; equipment types that have one)
  getPm: (jobId) => request('GET', `/jobs/${jobId}/pm`),
  savePm: (jobId, body) => request('PUT', `/jobs/${jobId}/pm`, body),
  signPm: (jobId, password) => request('POST', `/jobs/${jobId}/pm/signature`, { password }),
  unsignPm: (jobId) => request('DELETE', `/jobs/${jobId}/pm/signature`),
  pmReportUrl: (jobId) => `/api/jobs/${jobId}/pm/report`,

  addSetPoint: (jobId, data) => request('POST', `/jobs/${jobId}/set-points`, data),
  updateSetPoint: (jobId, spId, data) => request('PUT', `/jobs/${jobId}/set-points/${spId}`, data),
  deleteSetPoint: (jobId, spId) => request('DELETE', `/jobs/${jobId}/set-points/${spId}`),
  uploadDataFile: (jobId, spId, file, recordingDate) =>
    request('POST', `/jobs/${jobId}/set-points/${spId}/file`, fileForm('file', file, { recordingDate })),
  saveManualReadings: (jobId, spId, recordingDate, rows) =>
    request('PUT', `/jobs/${jobId}/set-points/${spId}/manual`, { recordingDate, rows }),
  // Water baths: reference + display readings at fixed minutes
  saveFurnaceReadings: (jobId, rows, comments) => request('PUT', `/jobs/${jobId}/single-readings`, { rows, comments }),
  saveBathReadings: (jobId, spId, rows) => request('PUT', `/jobs/${jobId}/set-points/${spId}/pairs`, { rows }),
  getReadings: (jobId, spId) => request('GET', `/jobs/${jobId}/set-points/${spId}/readings`),
  setWindow: (jobId, spId, start, end) => request('PUT', `/jobs/${jobId}/set-points/${spId}/window`, { start, end }),
  getResults: (jobId, spId) => request('GET', `/jobs/${jobId}/set-points/${spId}/results`),
  getJobResults: (jobId) => request('GET', `/jobs/${jobId}/results`),
};
