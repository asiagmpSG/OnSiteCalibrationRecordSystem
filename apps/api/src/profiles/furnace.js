/**
 * Calibration settings for MSD muffle furnaces. (Procedure numbers stay out of the website:
 * user decision, 16 Dec 2026.)
 *
 * Sources:
 * - MSD SOP for muffle furnaces, section 5.6: thermocouple through the exhaust vent; raise the
 *   furnace to each set point and stabilise for at least 30 minutes; record the thermocouple AND
 *   the furnace LED display. Set points 450, 800 and 1025 °C (MSD equipment table, ± 25.0).
 * - Asia GMP furnace report template (Cal_Report_MFJ46.docx / Cal_Report_QCMF04.docx): one row per
 *   set point with LED Display (a), Thermocouple (b), Acceptance Criteria (both a and b),
 *   Acceptance Criteria (a – b), Result (a – b), Pass / Fail; then a Comments box.
 * - User decisions 22 Dec 2026: tolerance from the unit (± 25, editable); Result (a – b) keeps its
 *   sign; Comments print "NA" when empty; reference instrument CR010 (Testo type K thermocouple).
 */
export const furnace = {
  code: 'msd-furnace',
  name: 'MSD furnace',
  equipmentName: 'Furnace',
  testName: 'Display vs thermocouple (one reading pair per set point)',
  pointsDefinedBy: 'MSD',
  unit: '°C',
  // How readings are taken: one display (a) + thermocouple (b) pair per set point, typed in.
  method: 'single',
  stabiliseMinutes: 30,
  // A new job takes the set points stored on the furnace.
  pointsFrom: 'equipment',
  defaultTolerance: '25',
  // Report layout: the furnace report (MFJ46 template).
  report: 'furnace',
  recording: null,
  tests: {},
};
