/**
 * Calibration settings for MSD water baths: "Temperature Variation", MSD WI-5040 v15.0
 * "Operation of Water Bath", sections 5.3 and 5.7.1. (Procedure numbers stay out of the
 * website: user decision, 16 Dec 2026.)
 *
 * Sources:
 * - WI-5040 5.3.1: variation between the bath display and a calibrated thermometer/thermocouple
 *   within ± 1 °C at each set point.
 * - WI-5040 5.7.1.5: read both the display and the thermometer at five-minute intervals over
 *   15 minutes (after the bath has stabilised).
 * - Asia GMP water bath report template (Cal_Report_WBK72.docx): rows at 0, 5, 10 and 15 minutes;
 *   columns Time, Serial Number, Measured Value Reference, Actual Measured Value, Deviation,
 *   Allowed Tolerance, Confirmation.
 * - Set points per bath from MSD's equipment table (user decision 16 Dec 2026): stored on each
 *   bath in the register, not one list for every bath.
 */
export const waterBath = {
  code: 'msd-water-bath',
  name: 'MSD water bath',
  equipmentName: 'Water Bath',
  testName: 'Temperature variation (display vs reference)',
  pointsDefinedBy: 'MSD',
  unit: '°C',
  // How readings are taken: pairs of reference + display at fixed minutes, typed in.
  method: 'display',
  display: { minutes: [0, 5, 10, 15] },
  // A new job takes the set points stored on the bath.
  pointsFrom: 'equipment',
  defaultTolerance: '1',
  // Report layout: the water bath report (WBK72 template).
  report: 'water-bath',
  recording: null,
  tests: {},
};
