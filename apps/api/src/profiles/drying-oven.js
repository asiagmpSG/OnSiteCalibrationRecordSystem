/**
 * Calibration settings for MSD drying ovens and ovens (same method, user confirmed 16 Dec 2026):
 * the Performance Check of
 * MSD WI-4930 v12.0 "Operation of Oven", section 5.5.4.
 *
 * Sources:
 * - WI-4930 Table 1 (5.3): Performance Check at 50 ± 2 °C, 105 ± 2 °C and 300 ± 6 °C.
 * - WI-4930 5.5.4: recorder at the centre of the empty oven; stabilise (e.g. one hour);
 *   monitor at 10-minute intervals for 3 hours; ALL recorded temperatures within tolerance.
 * - Manager (Dec 2026): 3 to 4 hours per point at 10-minute intervals; 3 hours is the default.
 *   More is recorded on site for build-up and stabilisation; the engineer chooses the window.
 * - DOK55 report (Dec 2026): results shown at the reference instrument's resolution.
 *
 * Not in this app (user decision, Dec 2026): the Accuracy Calibration (WI-4930 5.5.3) is
 * done on MSD's own form, and out-of-tolerance adjustment is handled outside the software.
 */
export const dryingOven = {
  code: 'msd-drying-oven',
  // Shown on the website: no customer procedure numbers on screens (user decision, 16 Dec 2026).
  name: 'MSD oven (drying oven / oven)',
  equipmentName: 'Drying Oven',
  testName: 'Performance Check',
  // Used in the method text: "... as defined by MSD (WI-4930)".
  pointsDefinedBy: 'MSD',
  unit: '°C',
  recording: {
    durationSeconds: 3 * 60 * 60, // default
    durationOptionsHours: [3, 4], // chosen per job
    intervalSeconds: 10 * 60,
  },
  reportDecimals: 'source',
  // How readings are taken: a long recording, every reading checked against the set point.
  method: 'recording',
  // Report layout: the oven report (DOK55 format).
  report: 'oven',
  // Set points a new job starts with (user decision, 8 Dec 2026); can be changed in step 2.
  // PM checklist done before calibration: the Drying Oven Maintenance Checklist (DOK55 form; user, 28 Dec 2026).
  pm: { checklist: 'oven' },
  defaultTest: 'performance',
  tests: {
    performance: {
      label: 'Performance Check',
      points: [
        { setpoint: '50', tolerance: '2' },
        { setpoint: '105', tolerance: '2' },
        { setpoint: '300', tolerance: '6' },
      ],
    },
  },
};

