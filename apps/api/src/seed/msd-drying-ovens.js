import { newId } from '../store.js';

/**
 * Starting equipment register: MSD drying ovens.
 *
 * Sources:
 * - MSD equipment table (Drying Oven: DOK56 / DOL60 / QCDO04 / QCDO05 / QCDO07 / DOK55 / DQCDO02 / TQCDO03).
 * - Customer name and address as printed on the MSD reports.
 * - DOK55 manufacturer and serial number from the DOK55 report (Dec 2026).
 * Manufacturer and serial number of the other ovens are not known yet: fill them in on the Equipment page.
 */
const MSD = {
  name: 'MSD International GmBH (Singapore Branch)',
  addressLines: ['50 Tuas West Drive', 'Singapore 638408'],
};

const OVENS = [
  { tag: 'DOK55', manufacturer: 'Thermo Scientific', serialNo: '42809961' },
  { tag: 'DOK56' },
  { tag: 'DOL60' },
  { tag: 'QCDO04' },
  { tag: 'QCDO05' },
  { tag: 'QCDO07' },
  { tag: 'DQCDO02' },
  { tag: 'TQCDO03' },
];

/** Adds the MSD drying ovens the first time the app runs (when there is no equipment file yet). */
export async function seedEquipmentIfEmpty(store) {
  if (await store.hasEquipmentFile()) return 0;
  const now = new Date().toISOString();
  for (const oven of OVENS) {
    await store.saveEquipment({
      id: newId('eq'),
      profile: 'msd-drying-oven',
      customer: MSD,
      name: 'Drying Oven',
      tag: oven.tag,
      manufacturer: oven.manufacturer ?? '',
      model: '',
      serialNo: oven.serialNo ?? '',
      location: '',
      createdAt: now,
      updatedAt: now,
    });
  }
  return OVENS.length;
}
