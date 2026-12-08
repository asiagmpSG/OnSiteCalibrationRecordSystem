import { Router } from 'express';
import { newId, isValidId } from '../../store.js';
import { profiles } from '../../profiles/drying-oven.js';
import { notFound } from '../../lib/errors.js';
import * as v from '../../lib/validate.js';

/**
 * Customer equipment register. Each item is one physical unit as the customer
 * identifies it (tag/ID), with the calibration profile it is calibrated by.
 * Selecting it on a job fills in the customer and equipment details.
 */
function readEquipmentFields(body) {
  return {
    profile: v.oneOf(body, 'profile', Object.keys(profiles), { required: true }),
    customer: {
      name: v.text(body?.customer ?? {}, 'name', { required: true }),
      addressLines: v.lines(body?.customer ?? {}, 'addressLines'),
      // Customer contact email (optional; for sending reports later).
      email: v.text(body?.customer ?? {}, 'email'),
    },
    name: v.text(body, 'name', { required: true }),
    tag: v.text(body, 'tag', { required: true }),
    manufacturer: v.text(body, 'manufacturer'),
    model: v.text(body, 'model'),
    serialNo: v.text(body, 'serialNo'),
    location: v.text(body, 'location'),
  };
}

export function equipmentRoutes(store) {
  const router = Router();

  async function load(id) {
    const item = isValidId(id) ? await store.getEquipment(id) : null;
    if (!item) throw notFound(`Equipment ${id} not found.`);
    return item;
  }

  router.get('/', async (req, res) => {
    const all = await store.listEquipment();
    res.json(all.sort((a, b) => a.customer.name.localeCompare(b.customer.name) || a.tag.localeCompare(b.tag)));
  });

  router.post('/', async (req, res) => {
    const now = new Date().toISOString();
    const item = { id: newId('eq'), ...readEquipmentFields(req.body), createdAt: now, updatedAt: now };
    res.status(201).json(await store.saveEquipment(item));
  });

  router.get('/:id', async (req, res) => {
    res.json(await load(req.params.id));
  });

  router.put('/:id', async (req, res) => {
    const existing = await load(req.params.id);
    const updated = { ...existing, ...readEquipmentFields(req.body), updatedAt: new Date().toISOString() };
    res.json(await store.saveEquipment(updated));
  });

  return router;
}
