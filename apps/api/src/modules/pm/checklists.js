/**
 * PM (preventive maintenance) checklists, done before calibration (user request, 28 Dec 2026).
 * Each equipment type's profile names the checklist it uses (profile.pm), so other groups can get
 * their own list later without changing the screens.
 *   layout      which printed form it fills ('oven' or 'general')
 *   fields      header boxes the engineer fills in (besides what comes from the job)
 *   frequencies PM frequency boxes (null: the form has none); askDate: the form has a PM date
 *   parameters  rows of the temperature / humidity table ([]: the form has none)
 * Item numbers on both forms skip numbers: renumbered 1 to 8 (user decision).
 */
export const pmChecklists = {
  // Asia GMP "Drying Oven Maintenance Checklist" (Oven_Preventive_Maintenence_Checklist_DOK55.docx,
  // PPM form Revision Date: 08 Apr 2025). Used for vacuum ovens too, with the name changed (user, 28 Dec 2026).
  oven: {
    code: 'oven',
    layout: 'oven',
    title: (equipmentName) => `${equipmentName} Maintenance Checklist`,
    formRevision: 'PPM form Revision Date: 08 Apr 2025',
    fields: [
      { key: 'serviceRefNo', label: 'Service Reference No.' },
      { key: 'contactPerson', label: 'Contact Person' },
      { key: 'contactNumber', label: 'Contact Number' },
    ],
    frequencies: null,
    askDate: false,
    items: [
      "Check for any physical damage on unit's housing",
      'Visually check there is no oil stain and leaks',
      'All door latches are in good condition',
      'Door opening / closing is smooth',
      'Check shelves are secured',
      'Check and clean the interior chamber and shelves',
      'Door gasket sealing is not damaged',
      'Test control panel keypads/switches for functionality',
    ],
    parameters: [],
  },
  // Asia GMP "General Temperature Equipment PM Checklist" (for dry blocks / probe calibrators /
  // temperature chambers; PPM form Revision Date: 08 Apr 2025). Not used by any equipment type yet.
  'general-temperature': {
    code: 'general-temperature',
    layout: 'general',
    title: () => 'GENERAL TEMPERATURE EQUIPMENT PREVENTIVE MAINTENANCE (PM) CHECKLIST',
    fields: [],
    askDate: true,
    subtitle: '(For Dry Block / Probe Calibrators / Temperature Chambers)',
    formRevision: 'PPM form Revision Date: 08 Apr 2025',
    equipmentTypes: ['Dry Block Calibrator', 'Temperature Chamber'], // and "Other: …"
    frequencies: ['Daily', 'Weekly', 'Monthly', 'Quarterly', 'Bi-Annual'],
    items: [
      "Check for any physical damage on unit's housing",
      'Visually check there is no corrosion or leaks',
      'Door opening / closing is smooth',
      'Door gasket is not damaged and airtight sealing',
      'Viewing panel is clear and no fogging present',
      'Check and clean the interior chamber / shelves',
      'Test control panel keypads/switches for functionality',
      'Power cable okay and wiring not exposed',
    ],
    parameters: [
      { key: 'temperature', label: 'Temperature (°C)', unit: '°C' },
      { key: 'humidity', label: 'Relative Humidity (%RH)', unit: '%RH' },
    ],
  },
};
