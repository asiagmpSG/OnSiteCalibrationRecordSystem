import { newId } from '../store.js';

/**
 * Starting equipment register: MSD drying ovens, ovens and water baths.
 *
 * Sources:
 * - MSD equipment table (Dec 2026):
 *   Drying Oven DOK56 / DOL60 / QCDO04 / QCDO05 / QCDO07 / DOK55 / DQCDO02 / TQCDO03;
 *   Oven BQUOVN08 / BQUOVN09 / DQCDO01 / OVNJ68 (same method and points as the drying ovens, user confirmed 16 Dec 2026);
 *   Water Bath WBK72–WBK76 / WBA49 at 40, 70 and 95 °C ± 1; WBB65 / WBC67 at 30, 50 and 70 °C ± 1;
 *   CRE26 at 25 °C ± 1 only (user confirmed 16 Dec 2026);
 *   Furnace MFJ46 / MFL09 / QCMF04 / BQUFUR02 at 450, 800 and 1025 °C ± 25.
 * - Customer name and address as printed on the MSD reports.
 * - DOK55 manufacturer and serial number from the DOK55 report (Dec 2026).
 * - WBC67 serial number from the water bath report template (Cal_Report_WBK72.docx).
 * Other manufacturers and serial numbers are not known yet: fill them in on each unit's page.
 */
const MSD = {
  name: 'MSD International GmBH (Singapore Branch)',
  addressLines: ['50 Tuas West Drive', 'Singapore 638408'],
};

const OVEN = 'msd-drying-oven';
const BATH = 'msd-water-bath';
const FURNACE = 'msd-furnace';
const points = (list, tolerance) => list.map((setpoint) => ({ setpoint, tolerance }));

const UNITS = [
  { profile: OVEN, name: 'Drying Oven', tag: 'DOK55', manufacturer: 'Thermo Scientific', serialNo: '42809961' },
  ...['DOK56', 'DOL60', 'QCDO04', 'QCDO05', 'QCDO07', 'DQCDO02', 'TQCDO03'].map((tag) => ({ profile: OVEN, name: 'Drying Oven', tag })),
  ...['BQUOVN08', 'BQUOVN09', 'DQCDO01', 'OVNJ68'].map((tag) => ({ profile: OVEN, name: 'Oven', tag })),
  ...['WBK72', 'WBK73', 'WBK74', 'WBK75', 'WBK76', 'WBA49'].map((tag) => ({ profile: BATH, name: 'Water Bath', tag, setPoints: points(['40', '70', '95'], '1') })),
  { profile: BATH, name: 'Water Bath', tag: 'WBB65', setPoints: points(['30', '50', '70'], '1') },
  { profile: BATH, name: 'Water Bath', tag: 'WBC67', serialNo: 'U11739002', setPoints: points(['30', '50', '70'], '1') },
  { profile: BATH, name: 'Water Bath', tag: 'CRE26', setPoints: points(['25'], '1') },
  ...['MFJ46', 'MFL09', 'QCMF04', 'BQUFUR02'].map((tag) => ({ profile: FURNACE, name: 'Furnace', tag, setPoints: points(['450', '800', '1025'], '25') })),
];

/**
 * Adds any MSD unit from the list above that isn't in the register yet (matched by tag and
 * customer). Runs at each server start, so units added to the list later also reach an
 * existing database. Never changes or removes existing equipment.
 */
export async function seedEquipmentIfEmpty(store) {
  const existing = new Set((await store.listEquipment())
    .filter((e) => e.customer.name.toLowerCase() === MSD.name.toLowerCase())
    .map((e) => e.tag.toUpperCase()));
  const now = new Date().toISOString();
  let added = 0;
  for (const unit of UNITS) {
    if (existing.has(unit.tag.toUpperCase())) continue;
    await store.saveEquipment({
      id: newId('eq'),
      profile: unit.profile,
      customer: MSD,
      name: unit.name,
      tag: unit.tag,
      manufacturer: unit.manufacturer ?? '',
      model: '',
      serialNo: unit.serialNo ?? '',
      location: '',
      setPoints: unit.setPoints ?? [],
      createdAt: now,
      updatedAt: now,
    });
    added += 1;
  }
  return added;
}
