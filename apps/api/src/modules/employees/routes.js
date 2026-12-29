import { Router } from 'express';
import multer from 'multer';
import { newId, isValidId } from '../../store.js';
import { badRequest, notFound } from '../../lib/errors.js';
import * as v from '../../lib/validate.js';

const IMAGE_TYPES = ['image/jpeg', 'image/png'];

/**
 * Employees: who can be the calibration engineer or approving officer on a job.
 * Stored in the calibration lab system's employees table (shared with that system on the branch).
 *   code        employee code (needed for a new employee; unique)
 *   name        the person's name (short name on the screens)
 *   reportName  how the name is printed on reports and certificates
 *   signature   the current signature image (a replaced one is kept, so reports signed with it still show it)
 *
 * GET  /api/employees
 * POST /api/employees                         { code, name, reportName }
 * PUT  /api/employees/:id                     { name, reportName }
 * POST /api/employees/:id/signature           form field "image" (PNG or JPEG)
 * GET  /api/employees/:id/signatures/:file    a signature image (current or earlier)
 */
export function employeeRoutes(store, { maxUploadBytes }) {
  const router = Router();
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: maxUploadBytes, files: 1 } });

  const readFields = (body) => ({
    name: v.text(body, 'name', { required: true }),
    reportName: v.text(body, 'reportName', { required: true }),
  });

  async function loadEmployee(id) {
    const employee = isValidId(id) ? await store.getEmployee(id) : null;
    if (!employee) throw notFound(`Employee ${id} not found.`);
    return employee;
  }

  router.get('/', async (req, res) => {
    res.json(await store.listEmployees());
  });

  router.post('/', async (req, res) => {
    const now = new Date().toISOString();
    const code = v.text(req.body, 'code', { required: true });
    const employee = { id: newId('emp'), code, ...readFields(req.body), signature: null, createdAt: now, updatedAt: now };
    res.status(201).json(await store.saveEmployee(employee));
  });

  router.put('/:id', async (req, res) => {
    const employee = await loadEmployee(req.params.id);
    res.json(await store.saveEmployee({ ...employee, ...readFields(req.body), updatedAt: new Date().toISOString() }));
  });

  router.post('/:id/signature', upload.single('image'), async (req, res) => {
    const employee = await loadEmployee(req.params.id);
    if (!req.file) throw badRequest('Attach the signature image as form field "image".');
    if (!IMAGE_TYPES.includes(req.file.mimetype)) throw badRequest('The signature must be a PNG or JPEG image.');
    await store.saveEmployeeSignature(employee.id, req.file.buffer, req.file.originalname);
    res.status(201).json(await store.getEmployee(employee.id));
  });

  router.get('/:id/signatures/:storedName', async (req, res) => {
    const employee = await loadEmployee(req.params.id);
    const image = await store.readEmployeeSignature(employee.id, req.params.storedName);
    if (!image) throw notFound('Signature image not found.');
    // The file name changes whenever the image changes, so the browser may keep it (no download on every visit).
    res.set('Cache-Control', 'private, max-age=31536000, immutable');
    res.type(image.mime).send(image.buffer);
  });

  return router;
}
