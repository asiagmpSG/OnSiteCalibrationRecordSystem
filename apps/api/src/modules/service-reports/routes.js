import { Router } from 'express';
import multer from 'multer';
import { hasFullAccess, checkPassword } from '../auth/auth.js';
import { profiles } from '../../profiles/index.js';
import { badRequest, notFound, forbidden } from '../../lib/errors.js';
import { cleanReport } from './content.js';
import { draftServiceReport } from './draft.js';

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

/**
 * Service report of a job (one per job), user request 28 Dec 2026:
 *   GET    /api/jobs/:id/service-report               saved report, or a first draft written from the job
 *   PUT    /api/jobs/:id/service-report               save { fields, details, jobComplete }
 *   POST   /api/jobs/:id/service-report/images        add a photo (form field "file")
 *   GET    /api/jobs/:id/service-report/images/:imgId the photo, byte for byte
 *   POST   /api/jobs/:id/service-report/signature     the job's engineer signs { password }
 *   DELETE /api/jobs/:id/service-report/signature     remove the signature
 * A signed report can't be changed: remove the signature first (keeps what was signed traceable).
 */
export function serviceReportRoutes(store, { maxUploadBytes }) {
  const router = Router();
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: maxUploadBytes, files: 1 } });

  async function loadJob(id) {
    const job = await store.getJob(id);
    if (!job) throw notFound(`Job ${id} not found.`);
    return job;
  }
  async function current(job) {
    const saved = await store.getServiceReport(job.id);
    if (saved) return saved;
    const pm = profiles[job.profile]?.pm ? await store.getPmCheck(job.id) : null;
    return { ...draftServiceReport(job, profiles[job.profile], pm), draft: true };
  }

  router.get('/:id/service-report', async (req, res) => {
    const job = await loadJob(req.params.id);
    res.json({ ...(await current(job)), engineerId: job.engineerId ?? null });
  });

  router.put('/:id/service-report', async (req, res) => {
    const job = await loadJob(req.params.id);
    const existing = await store.getServiceReport(job.id);
    if (existing?.signature) throw badRequest('This service report is signed. Remove the signature before changing it.');
    const ids = new Set(await store.listServiceImageIds(job.id));
    const report = { ...cleanReport(req.body, ids), signature: null, updatedAt: new Date().toISOString(), updatedBy: req.session.user.id };
    await store.saveServiceReport(job.id, report);
    res.json({ ...report, engineerId: job.engineerId ?? null });
  });

  router.post('/:id/service-report/images', upload.single('file'), async (req, res) => {
    const job = await loadJob(req.params.id);
    if (!req.file) throw badRequest('Choose a photo to add.');
    if (!IMAGE_TYPES.includes(req.file.mimetype)) throw badRequest('Photos must be JPEG, PNG, WebP or GIF images.');
    res.status(201).json(await store.saveServiceImage(job.id, req.file.buffer, req.file.originalname, req.file.mimetype));
  });

  router.get('/:id/service-report/images/:imgId', async (req, res) => {
    const image = await store.readServiceImage(req.params.id, req.params.imgId);
    if (!image) throw notFound('Photo not found.');
    res.set('Content-Type', image.contentType);
    res.set('Cache-Control', 'private, max-age=31536000, immutable');
    res.set('X-Content-Type-Options', 'nosniff');
    res.send(image.content);
  });

  // Only the job's calibration engineer, logged in as themselves, signs, after typing their password again.
  router.post('/:id/service-report/signature', async (req, res) => {
    const job = await loadJob(req.params.id);
    const user = req.session.user;
    if (!job.engineerId) throw badRequest('Choose the calibration engineer in step 1 (Details) first.');
    if (user.employeeId !== job.engineerId) throw forbidden('Only the engineer chosen on this job can sign the service report.');
    const employee = await store.getEmployee(job.engineerId);
    if (!employee?.signature) throw badRequest('There is no signature image for you yet. Add one on the Employees page.');
    const wrong = await checkPassword(store, user, req.body?.password);
    if (wrong) throw badRequest(wrong);
    const report = await current(job);
    delete report.draft;
    await store.keepEmployeeSignature(employee);
    report.signature = { employeeId: employee.id, name: employee.reportName, storedName: employee.signature.storedName, sha256: employee.signature.sha256, signedAt: new Date().toISOString(), userId: user.id };
    await store.saveServiceReport(job.id, report);
    res.json({ ...report, engineerId: job.engineerId });
  });

  router.delete('/:id/service-report/signature', async (req, res) => {
    const job = await loadJob(req.params.id);
    const report = await store.getServiceReport(job.id);
    if (!report) throw notFound('No service report yet.');
    const signed = report.signature;
    if (signed && signed.employeeId !== req.session.user.employeeId && !hasFullAccess(req.session.user)) {
      throw forbidden('Only the person who signed, or the Head Calibration Engineer or Management, can remove this signature.');
    }
    report.signature = null;
    await store.saveServiceReport(job.id, report);
    res.json({ ...report, engineerId: job.engineerId ?? null });
  });

  return router;
}
