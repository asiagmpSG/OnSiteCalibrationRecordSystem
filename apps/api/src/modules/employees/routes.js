import { Router } from 'express';
import multer from 'multer';
import { newId, isValidId } from '../../store.js';
import { badRequest, notFound } from '../../lib/errors.js';
import * as v from '../../lib/validate.js';

const IMAGE_TYPES = ['image/jpeg', 'image/png'];

/**
 * Employees: who can be the calibration engineer or approving officer on a job.
 *   name        the person's name
 *   reportName  how the name is printed on reports and certificates
 *   signature   the current signature image (stored byte for byte; a replaced one stays on disk,
 *               so reports signed with it still show it)
 *
 * GET  /api/employees
 * POST /api/employees                         { name, reportName }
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
    const employee = { id: newId('emp'), ...readFields(req.body), signature: null, createdAt: now, updatedAt: now };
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
    employee.signature = await store.saveEmployeeSignature(employee.id, req.file.buffer, req.file.originalname);
    employee.updatedAt = new Date().toISOString();
    res.status(201).json(await store.saveEmployee(employee));
  });

  router.get('/:id/signatures/:storedName', async (req, res) => {
    const employee = await loadEmployee(req.params.id);
    res.sendFile(store.employeeSignaturePath(employee.id, req.params.storedName), (err) => {
      if (err && !res.headersSent) res.status(404).json({ error: 'Signature image not found.' });
    });
  });

  return router;
}
