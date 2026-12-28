/**
 * Calibration settings for MSD vacuum ovens: a performance check like the drying oven's
 * (a long recording at 10-minute intervals; every reading within tolerance of the set point).
 *
 * Sources:
 * - MSD equipment table (Dec 2026): QCVO06 / VOL34 / VOL35 / VOL98 performance check at
 *   35 °C ± 5.0, 50 °C ± 2.0 and 110 °C ± 2.0; 502VO1 / 502VO8 at 50 °C and 110 °C ± 2.0.
 *   (Temperature accuracy and pressure accuracy are done on MSD's own form: not in this app.)
 * - Asia GMP vacuum oven reports VOL98 (1230631, Dec 2025, the layout to follow, user decision
 *   28 Dec 2026) and VOL34 (1232196, Jul 2026): 4 hours per set point, AccuMac reference,
 *   method "between RTD sensor and Vacuum Oven".
 * - User decisions 28 Dec 2026: same pass rule as the drying oven (every reading); recording
 *   3 h, 4 h or any other length (4 h to start with); the engineer may choose another window.
 */
export const vacuumOven = {
  code: 'msd-vacuum-oven',
  name: 'MSD vacuum oven',
  equipmentName: 'Vacuum Oven',
  testName: 'Performance Check',
  pointsDefinedBy: 'MSD',
  unit: '°C',
  recording: {
    durationSeconds: 4 * 60 * 60, // default (both reports: 4 hours)
    durationOptionsHours: [3, 4], // shown as buttons; any other length can be typed
    intervalSeconds: 10 * 60,
  },
  reportDecimals: 'source',
  method: 'recording',
  // A new job takes the set points stored on the unit (they differ between vacuum ovens).
  pointsFrom: 'equipment',
  defaultTolerance: '2',
  // Report layout: the oven report, with the vacuum oven wording and readings pages (VOL98).
  report: 'oven',
  reportVariant: 'vacuum',
  // "This is an on-site calibration between RTD sensor and Vacuum Oven."
  methodBetween: 'RTD sensor',
  // PM checklist done before calibration (user decisions 28 Dec 2026): the oven maintenance
  // checklist (drying oven form DOK55), titled "Vacuum Oven Maintenance Checklist".
  pm: { checklist: 'oven' },
  tests: {},
};
