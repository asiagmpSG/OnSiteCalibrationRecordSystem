import { Router } from 'express';
import multer from 'multer';
import { toSeconds, compareWithDisplay, compareDisplayAndReference } from '@agmp/calc-engine';
import { newId, isValidId } from '../../store.js';
import { APPROVER_ROLES, hasFullAccess, checkPassword } from '../auth/auth.js';
import { dateFromFilename, getAdapter } from '../import/adapters/index.js';
import { profiles } from '../../profiles/index.js';
import { badRequest, notFound, forbidden } from '../../lib/errors.js';
import * as v from '../../lib/validate.js';
import { parseFile, loadSetPointReadings, setPointResults, recordingSeconds, windowForStart, autoStart, applyAutoWindow, displayResults, singleResults } from './readings.js';

/** Job fields for the report, read from a request body. */
function readJobFields(body) {
  return {
    // The equipment register entry this job is for (its details are copied into the job below,
    // so the report keeps the values as they were at the time).
    equipmentId: v.text(body, 'equipmentId'),
    reportNo: v.text(body, 'reportNo'),
    jobNo: v.text(body, 'jobNo'),
    customer: {
      name: v.text(body?.customer ?? {}, 'name', { required: true }),
      addressLines: v.lines(body?.customer ?? {}, 'addressLines'),
      // Customer contact email (optional; for sending reports later).
      email: v.text(body?.customer ?? {}, 'email'),
    },
    equipment: {
      name: v.text(body?.equipment ?? {}, 'name', { required: true }),
      tag: v.text(body?.equipment ?? {}, 'tag'),
      manufacturer: v.text(body?.equipment ?? {}, 'manufacturer'),
      serialNo: v.text(body?.equipment ?? {}, 'serialNo'),
    },
    calibrationDate: v.date(body, 'calibrationDate'),
    recalibrationDate: v.date(body, 'recalibrationDate'),
    engineer: v.text(body, 'engineer'),
    approvingOfficer: v.text(body, 'approvingOfficer'),
    // Chosen from the employees; the printed names above then come from their "name on report".
    engineerId: v.text(body, 'engineerId'),
    approvingOfficerId: v.text(body, 'approvingOfficerId'),
    // Recording duration per set point in hours (profile options, e.g. 3 or 4). Empty = profile default.
    recordingHours: body?.recordingHours === undefined || body?.recordingHours === null || body?.recordingHours === '' ? null : Number(body.recordingHours),
    // Report wording. Paragraphs separated by a blank line.
    // Leave empty to use the text generated from the job and its results.
    methodText: v.text(body, 'methodText'),
    resultsText: v.text(body, 'resultsText'),
  };
}

export function jobRoutes(store, { maxUploadBytes }) {
  const router = Router();
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: maxUploadBytes, files: 1 } });

  async function loadJob(id) {
    const job = await store.getJob(id);
    if (!job) throw notFound(`Job ${id} not found.`);
    return job;
  }

  function findSetPoint(job, spId) {
    const setPoint = job.setPoints.find((s) => s.id === spId);
    if (!setPoint) throw notFound(`Set point ${spId} not found in job ${job.id}.`);
    return setPoint;
  }

  async function loadReference(id) {
    if (!id) throw badRequest('Choose the reference instrument for this set point first (step 2, Set points).');
    const reference = isValidId(id) ? await store.getReference(id) : null;
    if (!reference) throw badRequest(`Reference instrument ${id} not found.`);
    return reference;
  }

  async function saveJob(job) {
    job.updatedAt = new Date().toISOString();
    return store.saveJob(job);
  }

  // ---- Jobs ----

  router.get('/', async (req, res) => {
    const jobs = await store.listJobs();
    // progress: how far each job is, for the jobs list (set points, and how many have a recording window).
    // signed: whether the engineer / approving officer have signed (for "waiting for signature").
    res.json(jobs.map(({ id, reportNo, jobNo, customer, equipment, equipmentId, calibrationDate, recalibrationDate, engineer, createdAt, updatedAt, setPoints, signatures }) => ({
      id, reportNo, jobNo, customer: customer.name, equipment, equipmentId: equipmentId ?? null, calibrationDate, recalibrationDate, engineer, createdAt, updatedAt,
      // withWindow: set points with finished readings (a recording window, or all display readings typed).
      progress: { setPoints: setPoints.length, withWindow: setPoints.filter(setPointDone).length },
      signed: { engineer: Boolean(signatures?.engineer), approvingOfficer: Boolean(signatures?.approvingOfficer) },
    })));
  });

  /** The selected register entry, if any. */
  async function equipmentFor(fields) {
    if (!fields.equipmentId) return null;
    const equipment = isValidId(fields.equipmentId) ? await store.getEquipment(fields.equipmentId) : null;
    if (!equipment) throw badRequest(`Equipment ${fields.equipmentId} not found.`);
    return equipment;
  }

  /** The profile comes from the selected equipment, or the request, or the drying oven default. */
  async function profileFor(fields, body) {
    const equipment = await equipmentFor(fields);
    if (equipment) return equipment.profile;
    return v.oneOf(body, 'profile', Object.keys(profiles)) ?? 'msd-drying-oven';
  }

  function checkHours(fields, profileCode) {
    if (!profiles[profileCode].recording) {
      fields.recordingHours = null; // no long recording (e.g. water baths)
      return;
    }
    // 3 h / 4 h buttons, or any other length typed by the engineer (user decision 28 Dec 2026):
    // more than 0 and at most 48 hours, in steps of up to 2 decimals.
    const h = fields.recordingHours;
    if (h !== null && !(Number.isFinite(h) && h > 0 && h <= 48 && Math.round(h * 100) === h * 100)) {
      throw badRequest('"recordingHours" must be a number of hours above 0 and up to 48.');
    }
  }

  /**
   * A new job starts with the set points of the profile's default test (drying oven:
   * the Performance Check 50 / 105 / 300 °C), user decision 8 Dec 2026.
   * Water baths: the set points stored on the bath (MSD's equipment table, user decision 16 Dec 2026).
   * Reference instrument for each: the one used for the same set point on the most recent
   * job of the same profile (if it still exists); else the only instrument, if there is
   * just one; else none, and the engineer chooses it in step 2.
   */
  async function defaultSetPoints(profile, equipment = null) {
    const points = profile.pointsFrom === 'equipment'
      ? (equipment?.setPoints ?? [])
      : (profile.tests?.[profile.defaultTest]?.points ?? []);
    if (points.length === 0) return [];
    const [jobs, references] = await Promise.all([store.listJobs(), store.listReferences()]);
    const existing = new Set(references.map((r) => r.id));
    const lastUsed = (setpoint) => {
      for (const j of jobs) { // newest first
        if (j.profile !== profile.code) continue;
        const sp = j.setPoints.find((x) => Number(x.setpoint) === Number(setpoint) && existing.has(x.referenceId));
        if (sp) return sp.referenceId;
      }
      return references.length === 1 ? references[0].id : null;
    };
    return points.map((p) => ({
      id: newId('sp'), setpoint: p.setpoint, tolerance: p.tolerance, referenceId: lastUsed(p.setpoint), data: null, window: null,
    }));
  }

  const ROLES = { engineer: 'engineerId', approvingOfficer: 'approvingOfficerId' };

  /**
   * Chosen employees: check they exist and print their "name on report".
   * A newly chosen approving officer must have a Head Calibration Engineer or Management login,
   * and can't also be the engineer (user decision 14 Dec 2026). An older job keeps its approver.
   */
  async function applyEmployees(fields, previous = null) {
    for (const [role, idField] of Object.entries(ROLES)) {
      if (!fields[idField]) continue;
      const employee = isValidId(fields[idField]) ? await store.getEmployee(fields[idField]) : null;
      if (!employee) throw badRequest(`Employee ${fields[idField]} not found.`);
      if (role === 'approvingOfficer' && fields[idField] !== previous?.approvingOfficerId && !APPROVER_ROLES.includes(employee.role)) {
        throw badRequest(`${employee.name} can't be the approving officer: only the Head Calibration Engineer or Management can approve.`);
      }
      fields[role] = employee.reportName;
    }
    if (fields.engineerId && fields.engineerId === fields.approvingOfficerId) {
      throw badRequest('The calibration engineer and the approving officer must be different people.');
    }
  }

  router.post('/', async (req, res) => {
    const fields = readJobFields(req.body);
    await applyEmployees(fields);
    const profileCode = await profileFor(fields, req.body);
    checkHours(fields, profileCode);
    const now = new Date().toISOString();
    const job = { id: newId('job'), profile: profileCode, ...fields, setPoints: [], createdAt: now, updatedAt: now };
    job.setPoints = await defaultSetPoints(profiles[profileCode], await equipmentFor(fields));
    res.status(201).json(await store.saveJob(job));
  });

  router.get('/:id', async (req, res) => {
    res.json(await loadJob(req.params.id));
  });

  router.put('/:id', async (req, res) => {
    const job = await loadJob(req.params.id);
    const fields = readJobFields(req.body);
    await applyEmployees(fields, job);
    // A signature belongs to the person: a different engineer or approving officer clears it.
    for (const [role, idField] of Object.entries(ROLES)) {
      if (job.signatures?.[role] && job.signatures[role].employeeId !== fields[idField]) delete job.signatures[role];
    }
    if (fields.equipmentId) job.profile = await profileFor(fields, req.body);
    checkHours(fields, job.profile);
    const durationChanged = fields.recordingHours !== job.recordingHours;
    Object.assign(job, fields);
    // A new 3 h / 4 h choice moves the end of every window that has been set.
    if (durationChanged && profiles[job.profile].method === 'recording') {
      for (const setPoint of job.setPoints) {
        if (!setPoint.data) continue;
        const reference = await loadReference(setPoint.referenceId);
        const loaded = await loadSetPointReadings(store, job, setPoint, reference);
        if (setPoint.window) {
          // Same start, new end. If the recording is too short for the new duration, the window is cleared.
          setPoint.window = windowForStart(job, profiles[job.profile], loaded.readings, setPoint.window.start).window;
          if (!setPoint.window) setPoint.windowSource = null;
        } else {
          // No window yet (e.g. too short for 4 h): try the suggested start again.
          applyAutoWindow(job, profiles[job.profile], setPoint, loaded);
        }
      }
    }
    res.json(await saveJob(job));
  });

  // ---- Signing (on the report page) ----
  // Only the person chosen on the job signs, logged in as themselves, after typing their password again.
  // The approving officer must have a Head Calibration Engineer or Management login.
  // Their current signature image is copied, so a later new image doesn't change this report.

  router.post('/:id/signatures/:role', async (req, res) => {
    const job = await loadJob(req.params.id);
    const idField = ROLES[req.params.role];
    if (!idField) throw notFound(`No signer "${req.params.role}".`);
    const label = req.params.role === 'engineer' ? 'calibration engineer' : 'approving officer';
    if (!job[idField]) throw badRequest(`Choose the ${label} in step 1 (Details) first.`);
    const user = req.session.user;
    if (user.employeeId !== job[idField]) throw forbidden(`Only the ${label} chosen on this job can sign here.`);
    const employee = await store.getEmployee(job[idField]);
    if (!employee) throw badRequest(`The ${label} is no longer in the employee list.`);
    if (req.params.role === 'approvingOfficer' && !APPROVER_ROLES.includes(user.role)) {
      throw forbidden('Only the Head Calibration Engineer or Management can sign as approving officer.');
    }
    if (job.engineerId && job.engineerId === job.approvingOfficerId) {
      throw badRequest('The calibration engineer and the approving officer must be different people.');
    }
    if (!employee.signature) throw badRequest(`${employee.name} has no signature image yet. Add one on the Employees page.`);
    const wrong = await checkPassword(store, user, req.body?.password);
    if (wrong) throw badRequest(wrong);
    await store.keepEmployeeSignature(employee);
    job.signatures = {
      ...job.signatures,
      [req.params.role]: { employeeId: employee.id, name: employee.reportName, storedName: employee.signature.storedName, sha256: employee.signature.sha256, signedAt: new Date().toISOString(), userId: user.id },
    };
    res.json(await saveJob(job));
  });

  router.delete('/:id/signatures/:role', async (req, res) => {
    const job = await loadJob(req.params.id);
    if (!ROLES[req.params.role]) throw notFound(`No signer "${req.params.role}".`);
    // The person who signed, or the Head Calibration Engineer / Management, can remove a signature.
    const signed = job.signatures?.[req.params.role];
    if (signed && signed.employeeId !== req.session.user.employeeId && !hasFullAccess(req.session.user)) {
      throw forbidden('Only the person who signed, or the Head Calibration Engineer or Management, can remove this signature.');
    }
    if (job.signatures) delete job.signatures[req.params.role];
    res.json(await saveJob(job));
  });

  // ---- Set points ----

  router.post('/:id/set-points', async (req, res) => {
    const job = await loadJob(req.params.id);
    const reference = await loadReference(v.text(req.body, 'referenceId', { required: true }));
    const setPoint = {
      id: newId('sp'),
      setpoint: v.number(req.body, 'setpoint', { required: true }),
      tolerance: v.number(req.body, 'tolerance', { required: true }),
      referenceId: reference.id,
      data: null,
      window: null,
    };
    job.setPoints.push(setPoint);
    await saveJob(job);
    res.status(201).json(setPoint);
  });

  router.put('/:id/set-points/:spId', async (req, res) => {
    const job = await loadJob(req.params.id);
    const setPoint = findSetPoint(job, req.params.spId);
    const referenceId = v.text(req.body, 'referenceId', { required: true });
    if (referenceId !== setPoint.referenceId && setPoint.data) {
      throw badRequest('This set point already has data from another reference instrument. Delete the set point and add it again.');
    }
    await loadReference(referenceId);
    setPoint.setpoint = v.number(req.body, 'setpoint', { required: true });
    setPoint.tolerance = v.number(req.body, 'tolerance', { required: true });
    setPoint.referenceId = referenceId;
    await saveJob(job);
    res.json(setPoint);
  });

  router.delete('/:id/set-points/:spId', async (req, res) => {
    // Removes the set point from the job. Uploaded files stay in the job's files folder.
    const job = await loadJob(req.params.id);
    findSetPoint(job, req.params.spId);
    job.setPoints = job.setPoints.filter((s) => s.id !== req.params.spId);
    await saveJob(job);
    res.status(204).end();
  });

  // ---- Data: file upload or manual entry ----

  router.post('/:id/set-points/:spId/file', upload.single('file'), async (req, res) => {
    const job = await loadJob(req.params.id);
    const setPoint = findSetPoint(job, req.params.spId);
    onlyRecording(job);
    const reference = await loadReference(setPoint.referenceId);
    if (reference.importFormat === 'manual') throw badRequest('This reference instrument is set to manual entry; enter the readings instead.');
    if (!req.file) throw badRequest('Attach the data file as form field "file".');

    const adapter = getAdapter(reference.importFormat);
    const recordingDate = v.date(req.body, 'recordingDate') ?? dateFromFilename(req.file.originalname);
    if (adapter.needsRecordingDate && !recordingDate) {
      throw badRequest('This file has no dates. Give "recordingDate" (YYYY-MM-DD) for the first reading.');
    }

    // Read it once before saving, so an unreadable file is rejected straight away.
    parseFile(reference, req.file.buffer, recordingDate);
    const saved = await store.saveJobFile(job.id, req.file.buffer, req.file.originalname);
    setPoint.data = { kind: 'file', format: reference.importFormat, recordingDate, ...saved };

    const loaded = await loadSetPointReadings(store, job, setPoint, reference);
    // Start: the "(start)" note in the file, else where the readings stabilise; end from the duration.
    applyAutoWindow(job, profiles[job.profile], setPoint, loaded);
    await saveJob(job);
    res.status(201).json({ setPoint, import: summariseImport(loaded) });
  });

  router.put('/:id/set-points/:spId/manual', async (req, res) => {
    const job = await loadJob(req.params.id);
    const setPoint = findSetPoint(job, req.params.spId);
    onlyRecording(job);
    const recordingDate = v.date(req.body, 'recordingDate', { required: true });
    const rows = req.body?.rows;
    if (!Array.isArray(rows) || rows.length === 0) throw badRequest('"rows" must be a list of { time, value }.');
    setPoint.data = {
      kind: 'manual',
      recordingDate,
      rows: rows.map((r) => ({ time: String(r?.time ?? '').trim(), value: String(r?.value ?? '').trim() })),
      enteredAt: new Date().toISOString(),
    };
    const reference = await loadReference(setPoint.referenceId);
    const loaded = await loadSetPointReadings(store, job, setPoint, reference);
    applyAutoWindow(job, profiles[job.profile], setPoint, loaded);
    await saveJob(job);
    res.json({ setPoint, import: summariseImport(loaded) });
  });

  /**
   * Display-vs-reference readings (water baths): one row per fixed minute (0, 5, 10, 15) with the
   * reference and display values exactly as typed. Saving replaces the previous rows; empty values
   * are allowed while entering (the set point is then not finished). Deviation and pass/fail are
   * worked out by the server, never stored.
   *   PUT /api/jobs/:id/set-points/:spId/pairs   { rows: [{ minute, reference, display }] }
   */
  router.put('/:id/set-points/:spId/pairs', async (req, res) => {
    const job = await loadJob(req.params.id);
    const setPoint = findSetPoint(job, req.params.spId);
    const profile = profiles[job.profile];
    if (profile.method !== 'display') throw badRequest('This job records readings over time: upload a file or enter the readings instead.');
    if (!setPoint.referenceId) throw badRequest('Choose the reference instrument for this set point first (step 2, Set points).');
    const rows = req.body?.rows;
    if (!Array.isArray(rows)) throw badRequest('"rows" must be a list of { minute, reference, display }.');
    const byMinute = new Map(rows.map((r) => [Number(r?.minute), r]));
    const clean = (value) => String(value ?? '').trim().slice(0, 20);
    setPoint.data = {
      kind: 'pairs',
      rows: profile.display.minutes.map((minute) => ({ minute, reference: clean(byMinute.get(minute)?.reference), display: clean(byMinute.get(minute)?.display) })),
      enteredAt: new Date().toISOString(),
    };
    // Typed text that isn't a number is refused straight away, so nothing is guessed later.
    const bad = compareWithDisplay(setPoint.data.rows, setPoint.tolerance).issues.find((i) => i.severity === 'error');
    if (bad) throw badRequest(bad.message);
    await saveJob(job);
    res.json({ setPoint, results: displayResults(profile, setPoint) });
  });

  /**
   * One reading pair per set point (furnaces): the display (a) and the thermocouple (b) for every
   * set point, saved together with the job's Comments. Values are kept exactly as typed; empty
   * values are allowed while entering. a − b and pass/fail are worked out by the server, never stored.
   *   PUT /api/jobs/:id/single-readings   { rows: [{ setPointId, display, reference }], comments }
   */
  router.put('/:id/single-readings', async (req, res) => {
    const job = await loadJob(req.params.id);
    const profile = profiles[job.profile];
    if (profile.method !== 'single') throw badRequest('This job does not take one reading pair per set point.');
    const rows = req.body?.rows;
    if (!Array.isArray(rows)) throw badRequest('"rows" must be a list of { setPointId, display, reference }.');
    const clean = (value) => String(value ?? '').trim().slice(0, 20);
    const bySetPoint = new Map(rows.map((r) => [r?.setPointId, r]));
    for (const id of bySetPoint.keys()) findSetPoint(job, id);
    for (const setPoint of job.setPoints) {
      const row = bySetPoint.get(setPoint.id);
      if (!row) continue;
      if (!setPoint.referenceId) throw badRequest(`Choose the reference instrument for ${setPoint.setpoint} °C first (step 2, Set points).`);
      const data = { kind: 'single', display: clean(row.display), reference: clean(row.reference), enteredAt: new Date().toISOString() };
      // Typed text that isn't a number is refused straight away, so nothing is guessed later.
      const bad = compareDisplayAndReference([{ setPoint: setPoint.setpoint, display: data.display, reference: data.reference }], setPoint.tolerance)
        .issues.find((i) => i.severity === 'error');
      if (bad) throw badRequest(bad.message);
      setPoint.data = data;
    }
    if (req.body?.comments !== undefined) job.comments = String(req.body.comments ?? '').trim().slice(0, 2000);
    await saveJob(job);
    res.json({ job, results: job.setPoints.map((sp) => singleResults(profile, sp)) });
  });

  router.get('/:id/set-points/:spId/readings', async (req, res) => {
    const job = await loadJob(req.params.id);
    const setPoint = findSetPoint(job, req.params.spId);
    onlyRecording(job);
    const reference = await loadReference(setPoint.referenceId);
    const loaded = await loadSetPointReadings(store, job, setPoint, reference);
    if (!loaded) throw badRequest('No data yet for this set point.');
    res.json({
      ...summariseImport(loaded),
      window: setPoint.window,
      windowSource: setPoint.windowSource ?? null,
      autoStart: autoStart(job, profiles[job.profile], setPoint, loaded),
      readings: loaded.readings,
    });
  });

  // ---- Window ----

  /**
   * Set the window. Usually only "start" is sent: the end is the reading closest to
   * start + the job's recording duration. An explicit "end" is still accepted.
   */
  router.put('/:id/set-points/:spId/window', async (req, res) => {
    const job = await loadJob(req.params.id);
    const setPoint = findSetPoint(job, req.params.spId);
    onlyRecording(job);
    const start = v.timestamp(req.body, 'start');
    let window;
    let auto = null;
    if (req.body?.end) {
      window = { start, end: v.timestamp(req.body, 'end') };
      if (toSeconds(window.end) < toSeconds(window.start)) throw badRequest('The window end is before its start.');
    } else {
      const reference = await loadReference(setPoint.referenceId);
      const loaded = await loadSetPointReadings(store, job, setPoint, reference);
      if (!loaded) throw badRequest('No data yet for this set point.');
      const found = windowForStart(job, profiles[job.profile], loaded.readings, start);
      if (!found.window) throw badRequest(found.issues[0].message);
      window = found.window;
      auto = autoStart(job, profiles[job.profile], setPoint, loaded);
    }
    setPoint.window = window;
    // Keep track of where the start came from: the suggestion, or the engineer's own choice.
    if (auto && start === auto.start) setPoint.windowSource = auto.source;
    else if (auto && start === auto.stable) setPoint.windowSource = 'stable';
    else if (auto && start === auto.note) setPoint.windowSource = 'marker';
    else setPoint.windowSource = 'engineer';
    await saveJob(job);
    res.json(setPoint);
  });

  // ---- Results ----

  router.get('/:id/set-points/:spId/results', async (req, res) => {
    const job = await loadJob(req.params.id);
    const setPoint = findSetPoint(job, req.params.spId);
    res.json(await resultsFor(job, setPoint));
  });

  router.get('/:id/results', async (req, res) => {
    const job = await loadJob(req.params.id);
    // All set points at once (each reads its own file), not one after another.
    const results = await Promise.all(job.setPoints.map((setPoint) => resultsFor(job, setPoint)));
    res.json({ jobId: job.id, setPoints: results });
  });

  async function resultsFor(job, setPoint) {
    if (profiles[job.profile].method === 'display') return displayResults(profiles[job.profile], setPoint);
    if (profiles[job.profile].method === 'single') return singleResults(profiles[job.profile], setPoint);
    if (!setPoint.referenceId) {
      return { setPointId: setPoint.id, setpoint: setPoint.setpoint, tolerance: setPoint.tolerance, unit: profiles[job.profile].unit, ready: false, reason: 'Choose the reference instrument in step 2.' };
    }
    const reference = await loadReference(setPoint.referenceId);
    const loaded = await loadSetPointReadings(store, job, setPoint, reference);
    const profile = profiles[job.profile];
    return setPointResults(profile, setPoint, loaded, recordingSeconds(job, profile));
  }

  return router;
}

/** File upload, typed recordings and recording windows are for recording tests (ovens) only. */
function onlyRecording(job) {
  if (profiles[job.profile].method !== 'recording') {
    throw badRequest('This job takes reference and display readings typed in step 3, not a recording.');
  }
}

/** A set point whose readings are finished: a recording window, or every display reading typed. */
function setPointDone(sp) {
  if (sp.window) return true;
  if (sp.data?.kind === 'single') {
    return compareDisplayAndReference([{ setPoint: sp.setpoint, display: sp.data.display, reference: sp.data.reference }], sp.tolerance).complete;
  }
  return sp.data?.kind === 'pairs' && compareWithDisplay(sp.data.rows, sp.tolerance).complete;
}

function summariseImport(loaded) {
  return {
    format: loaded.format,
    instrument: loaded.instrument,
    channels: loaded.channels,
    channel: loaded.channel,
    readingCount: loaded.readings.length,
    first: loaded.readings[0]?.timestamp ?? null,
    last: loaded.readings.at(-1)?.timestamp ?? null,
    suggestedWindow: loaded.suggestedWindow,
    issues: loaded.issues,
  };
}
