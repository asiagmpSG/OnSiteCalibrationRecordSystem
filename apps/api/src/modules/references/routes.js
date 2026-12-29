import { Router } from 'express';
import multer from 'multer';
import { newId, isValidId } from '../../store.js';
import { adapters } from '../import/adapters/index.js';
import { badRequest, notFound } from '../../lib/errors.js';
import * as v from '../../lib/validate.js';

const IMAGE_TYPES = ['image/jpeg', 'image/png'];

/** Fields of a reference instrument, read from a request body. */
function readReferenceFields(body) {
  return {
    // Code in the lab's reference list (A, B, … or CR001). Empty = the serial number.
    code: v.text(body, 'code'),
    name: v.text(body, 'name', { required: true }),
    model: v.text(body, 'model'),
    serialNo: v.text(body, 'serialNo', { required: true }),
    certificateNo: v.text(body, 'certificateNo', { required: true }),
    calibrationLab: v.text(body, 'calibrationLab'),
    // Some certificates state no due date (the interval is decided by the user): may be empty.
    dueDate: v.date(body, 'dueDate'),
    importFormat: v.oneOf(body, 'importFormat', Object.keys(adapters), { required: true }),
    // testo files hold several channels: which column holds the temperature, e.g. "°C TC [498]".
    channel: v.text(body, 'channel'),
    // testo files: order of day and month in the dates.
    dateFormat: v.oneOf(body, 'dateFormat', ['MM-DD-YY', 'DD-MM-YY']) ?? 'MM-DD-YY',
    // How the method text names this instrument, e.g. "Reference RTD" or "thermocouple sensor".
    methodLabel: v.text(body, 'methodLabel'),
  };
}

export function referenceRoutes(store, { maxUploadBytes }) {
  const router = Router();
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: maxUploadBytes, files: 1 } });

  async function loadReference(id) {
    const reference = isValidId(id) ? await store.getReference(id) : null;
    if (!reference) throw notFound(`Reference instrument ${id} not found.`);
    return reference;
  }

  router.get('/', async (req, res) => {
    res.json(await store.listReferences());
  });

  router.post('/', async (req, res) => {
    const now = new Date().toISOString();
    const reference = { id: newId('ref'), ...readReferenceFields(req.body), certificateImages: [], createdAt: now, updatedAt: now };
    res.status(201).json(await store.saveReference(reference));
  });

  router.get('/:id', async (req, res) => {
    res.json(await loadReference(req.params.id));
  });

  router.put('/:id', async (req, res) => {
    const existing = await loadReference(req.params.id);
    const updated = { ...existing, ...readReferenceFields(req.body), updatedAt: new Date().toISOString() };
    res.json(await store.saveReference(updated));
  });

  // Calibration certificate pages, as images, in page order.
  router.post('/:id/images', upload.single('image'), async (req, res) => {
    const reference = await loadReference(req.params.id);
    if (!req.file) throw badRequest('Attach the certificate image as form field "image".');
    if (!IMAGE_TYPES.includes(req.file.mimetype)) throw badRequest('Certificate images must be JPEG or PNG.');
    const saved = await store.saveReferenceImage(reference.id, req.file.buffer, req.file.originalname);
    reference.certificateImages.push(saved);
    reference.updatedAt = new Date().toISOString();
    res.status(201).json(await store.saveReference(reference));
  });

  router.get('/:id/images/:storedName', async (req, res) => {
    const reference = await loadReference(req.params.id);
    const image = reference.certificateImages.find((i) => i.storedName === req.params.storedName);
    if (!image) throw notFound('Image not found.');
    const file = await store.readReferenceImage(reference.id, image.storedName);
    if (!file) throw notFound('Image not found.');
    // The file name changes whenever the image changes, so the browser may keep it (no download on every visit).
    res.set('Cache-Control', 'private, max-age=31536000, immutable');
    res.type(file.mime).send(file.buffer);
  });

  router.delete('/:id/images/:storedName', async (req, res) => {
    // Removes the image from the list; the image itself stays in the database (marked removed).
    const reference = await loadReference(req.params.id);
    const before = reference.certificateImages.length;
    reference.certificateImages = reference.certificateImages.filter((i) => i.storedName !== req.params.storedName);
    if (reference.certificateImages.length === before) throw notFound('Image not found.');
    reference.updatedAt = new Date().toISOString();
    res.json(await store.saveReference(reference));
  });

  return router;
}
