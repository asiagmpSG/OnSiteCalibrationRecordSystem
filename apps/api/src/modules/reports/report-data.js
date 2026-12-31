import { APPROVER_ROLES, hasFullAccess } from '../auth/auth.js';
import { loadSetPointReadings, setPointResults, recordingSeconds, displayResults, singleResults } from '../jobs/readings.js';
import { formatDate, joinWithAnd, signed } from './format.js';

/**
 * Collect everything the report needs for one job: references used, results per
 * set point, report text, and warnings for the reviewer (shown on screen only).
 * Nothing here changes stored data.
 */
/** user: who is logged in (decides whose sign box is clickable). */
export async function buildReportData(store, job, profile, user = null) {
  const warnings = [];
  const references = [];
  const setPoints = [];

  // Load every set point at the same time (each needs its reference and data file), then go
  // through them in order, so warnings and pages keep the set point order (speed fix, 29 Dec 2026).
  const referenceById = new Map();
  const referenceFor = (id) => {
    if (!referenceById.has(id)) referenceById.set(id, store.getReference(id));
    return referenceById.get(id);
  };
  const loadedAll = await Promise.all(job.setPoints.map(async (setPoint) => {
    if (!setPoint.referenceId) return {};
    const reference = await referenceFor(setPoint.referenceId);
    if (!reference || profile.method === 'display' || profile.method === 'single') return { reference };
    return { reference, loaded: await loadSetPointReadings(store, job, setPoint, reference) };
  }));

  job.setPoints.forEach((setPoint, index) => {
    const label = `Set point ${setPoint.setpoint} °C`;
    if (!setPoint.referenceId) {
      warnings.push(`${label}: no reference instrument chosen.`);
      return;
    }
    const { reference, loaded } = loadedAll[index];
    if (!reference) {
      warnings.push(`${label}: reference instrument ${setPoint.referenceId} not found.`);
      return;
    }
    if (!references.some((r) => r.id === reference.id)) references.push(reference);

    let result;
    if (profile.method === 'display') {
      result = displayResults(profile, setPoint);
    } else if (profile.method === 'single') {
      result = singleResults(profile, setPoint);
      if (result.ready && !result.row.pass) {
        const r = result.row;
        const why = [!r.aWithin && 'display (a) outside', !r.bWithin && 'thermocouple (b) outside', !r.diffWithin && 'a − b outside'].filter(Boolean).join(', ');
        warnings.push(`${label}: Fail (${why} ± ${setPoint.tolerance} °C).`);
      }
    } else {
      result = setPointResults(profile, setPoint, loaded, recordingSeconds(job, profile));
    }
    setPoints.push({ setPoint, reference, result });

    if (!result.ready) {
      warnings.push(`${label}: ${result.reason}`);
    }
    for (const issue of [...(result.importIssues ?? []), ...(result.issues ?? [])]) {
      if (issue.severity !== 'info') warnings.push(`${label}: ${issue.message}`);
    }
  });

  if (job.setPoints.length === 0) warnings.push('The job has no set points.');

  const required = {
    reportNo: 'Report No.', jobNo: 'Job No.', calibrationDate: 'Calibration date',
    recalibrationDate: 'Recalibration date', engineer: 'Calibration engineer', approvingOfficer: 'Approving officer',
  };
  for (const [field, name] of Object.entries(required)) {
    if (!job[field]) warnings.push(`${name} is not filled in.`);
  }

  for (const ref of references) {
    if (job.calibrationDate && ref.dueDate && ref.dueDate < job.calibrationDate) {
      warnings.push(`${ref.name} (${ref.certificateNo}): certificate was due on ${formatDate(ref.dueDate)}, before the calibration date.`);
    }
    if (!ref.dueDate) {
      warnings.push(`${ref.name} (${ref.certificateNo}): no recalibration date entered, so the Recalibration Date column is empty.`);
    }
    if (ref.certificateImages.length === 0) {
      warnings.push(`${ref.name}: no calibration certificate images uploaded.`);
    }
  }

  // Who signs, and whether they have (signing is done on the report page, screen only).
  const signers = {};
  for (const [role, idField, label] of [['engineer', 'engineerId', 'Calibration engineer'], ['approvingOfficer', 'approvingOfficerId', 'Approving officer']]) {
    const employee = job[idField] ? await store.getEmployee(job[idField]) : null;
    const signed = job.signatures?.[role] ?? null;
    let cannotSign = null;
    if (!job[idField]) cannotSign = `Choose the ${label.toLowerCase()} in step 1 to sign here.`;
    else if (!employee) cannotSign = `${label} not found in the employee list.`;
    else if (!employee.signature) cannotSign = `${employee.name} has no signature image yet (Employees page).`;
    else if (user?.employeeId !== job[idField]) cannotSign = `Waiting for ${employee.name} to sign.`;
    else if (role === 'approvingOfficer' && !APPROVER_ROLES.includes(user.role)) cannotSign = 'Only the Head Calibration Engineer or Management can sign as approving officer.';
    else if (job.engineerId === job.approvingOfficerId) cannotSign = 'The engineer and the approving officer must be different people (step 1).';
    signers[role] = {
      // Printed name: as signed; else the employee's current "name on report"; else as typed on the job.
      name: signed?.name ?? employee?.reportName ?? job[role],
      signed: signed && { url: `/api/employees/${encodeURIComponent(signed.employeeId)}/signatures/${encodeURIComponent(signed.storedName)}`, signedAt: signed.signedAt },
      // The person who signed, or the Head Calibration Engineer / Management, can remove it.
      canRemove: Boolean(signed && user && (signed.employeeId === user.employeeId || hasFullAccess(user))),
      cannotSign,
    };
    if (!signed) warnings.push(`${label}: not signed yet.`);
  }

  const waterBath = profile.report === 'water-bath';
  // The furnace report has no Method or Results paragraphs (MFJ46 template).
  const furnace = profile.report === 'furnace';
  // Vacuum ovens: the oven report with the VOL98 wording.
  const vacuum = profile.reportVariant === 'vacuum';
  const generatedResults = furnace ? { paragraphs: [], warnings: [] }
    : vacuum ? vacuumResultsText(job, setPoints, profile)
    : waterBath ? waterBathResultsText(setPoints) : defaultResultsText(job, setPoints, profile);
  warnings.push(...generatedResults.warnings);

  return {
    job,
    signers,
    profile,
    references,
    setPoints,
    // The engineer's own text, if entered, replaces the generated text.
    // Always the generated text in the issued wording (user decision: no hand-edited report text).
    methodParagraphs: furnace ? [] : waterBath ? waterBathMethodText(job, profile)
      : vacuum ? vacuumMethodText(job, profile) : defaultMethodText(job, profile, references),
    // Furnace report Comments box: the engineer's text, or "NA" when there is nothing (user decision 22 Dec 2026).
    comments: job.comments?.trim() ? job.comments.trim() : 'NA',
    resultsParagraphs: generatedResults.paragraphs,
    warnings,
  };
}

/**
 * Method text in the exact wording of the issued DOK55 report. Only the values
 * (instrument names, equipment, tolerances, set points, hours, who defined the points)
 * come from the job and the profile. The report format must not change.
 *
 * DOK55:
 *   "This is an on-site calibration between Reference RTD, thermocouple sensor and Drying Oven."
 *   "The acceptance criteria of the calibration is the deviation between reference equipment
 *    reading and that of the Drying Oven should be within ± 2, ± 2, ± 6 °C respectively."
 *   "The calibration by comparison method was carried at 3 different temperature set points,
 *    namely +50°C, +105°C and +300°C for 3 hours. These 3 calibration temperature set points
 *    were defined by MSD."
 * The instrument words come from each reference instrument's "method label".
 */
export function defaultMethodText(job, profile, references = []) {
  const equipment = job.equipment.name;
  const sps = job.setPoints;
  const hours = recordingSeconds(job, profile) / 3600;
  const duration = `${hours} hour${hours === 1 ? '' : 's'}`;
  const tolerances = sps.map((s) => `± ${s.tolerance}`).join(', ');
  const points = joinWithAnd(sps.map((s) => `${signed(s.setpoint)}°C`));
  const labels = references.map((r) => r.methodLabel).filter(Boolean);
  const between = references.length > 0 && labels.length === references.length
    ? joinWithAnd([...labels, equipment])
    : `the reference equipment and the ${equipment}`;

  const text = [`This is an on-site calibration between ${between}.`];
  if (sps.length === 0) return text;

  const definedBy = profile.pointsDefinedBy;
  if (sps.length === 1) {
    text.push(`The acceptance criteria of the calibration is the deviation between reference equipment reading and that of the ${equipment} should be within ${tolerances} °C.`);
    text.push(`The calibration by comparison method was carried at the temperature set point of ${points} for ${duration}.${definedBy ? ` This calibration temperature set point was defined by ${definedBy}.` : ''}`);
  } else {
    text.push(`The acceptance criteria of the calibration is the deviation between reference equipment reading and that of the ${equipment} should be within ${tolerances} °C respectively.`);
    text.push(`The calibration by comparison method was carried at ${sps.length} different temperature set points, namely ${points} for ${duration}.${definedBy ? ` These ${sps.length} calibration temperature set points were defined by ${definedBy}.` : ''}`);
  }
  return text;
}

/**
 * Results statement in the exact wording of the issued DOK55 report:
 *   "The results of the comparison between Reference Equipment and oven sensor values are within
 *    ± 2, ± 2 and ± 6 °C respectively (acceptance temperature deviation). The correction of
 *    reference equipment has been applied."
 *
 * It is printed only when every reading in every window is within ± tolerance of its set point
 * (WI-4930 5.5.4: ALL recorded temperatures within tolerance). Otherwise the report makes
 * no claim and the reviewer is warned.
 */
export function defaultResultsText(job, setPoints, profile = {}) {
  const warnings = [];
  const neutral = 'The maximum, minimum and average reference readings for each set point are shown below.';

  if (setPoints.length === 0) return { paragraphs: [], warnings };
  if (setPoints.some((s) => !s.result.ready)) return { paragraphs: [neutral], warnings };

  const outside = setPoints.filter((s) => s.result.readingsOutsideTolerance > 0);
  for (const { setPoint, result } of outside) {
    const n = result.readingsOutsideTolerance;
    warnings.push(`Set point ${setPoint.setpoint} °C: ${n} reading${n === 1 ? '' : 's'} outside ± ${setPoint.tolerance} °C (largest deviation ${result.exact.largestDeviation} °C). The procedure requires all recorded temperatures to be within tolerance, so the report does not state that the results are within tolerance.`);
  }
  if (outside.length > 0) return { paragraphs: [neutral], warnings };

  const tolerances = joinWithAnd(setPoints.map((s) => `± ${s.setPoint.tolerance}`));
  const sentence = setPoints.length === 1
    ? `The results of the comparison between Reference Equipment and oven sensor values are within ${tolerances} °C (acceptance temperature deviation).`
    : `The results of the comparison between Reference Equipment and oven sensor values are within ${tolerances} °C respectively (acceptance temperature deviation).`;
  return { paragraphs: [`${sentence} The correction of reference equipment has been applied.`], warnings };
}

/**
 * Set points grouped by tolerance, in order: [{ tolerance: '5', points: ['35'] }, { tolerance: '2', points: ['50', '110'] }].
 * Used by the vacuum oven wording ("± 5 °C (for 35 °C) and ± 2 °C (for 50 and 110 °C)").
 */
function byTolerance(setPoints) {
  const groups = [];
  for (const sp of setPoints) {
    const t = String(sp.tolerance);
    const group = groups.find((g) => g.tolerance === t);
    if (group) group.points.push(String(sp.setpoint));
    else groups.push({ tolerance: t, points: [String(sp.setpoint)] });
  }
  return groups;
}

/**
 * Vacuum oven method text in the exact wording of the VOL98 report (1230631), user decision 28 Dec 2026.
 * Only the set points, tolerances and recording length come from the job ("°C" as everywhere in the app):
 *   "This is an on-site calibration between RTD sensor and Vacuum Oven."
 *   "The acceptance criteria of the calibration is the deviation between reference equipment reading and
 *    that of the Vacuum Oven should be within ± 5 °C (for 35 °C) and ± 2 °C (for 50 and 110 °C)."
 *   "The calibration by comparison method was carried at 3 different temperature set points, namely
 *    +35°C, +50°C and +110°C for 4 hours. These 3 calibration temperature set points were defined by MSD."
 * With one tolerance for all points (e.g. 502VO1: 50 and 110 °C ± 2) the criteria read "within ± 2 °C."
 */
export function vacuumMethodText(job, profile) {
  const equipment = job.equipment.name;
  const sps = job.setPoints;
  const text = [`This is an on-site calibration between ${profile.methodBetween} and ${equipment}.`];
  if (sps.length === 0) return text;
  const hours = recordingSeconds(job, profile) / 3600;
  const duration = `${hours} hour${hours === 1 ? '' : 's'}`;
  const groups = byTolerance(sps);
  const criteria = groups.length === 1
    ? `± ${groups[0].tolerance} °C`
    : joinWithAnd(groups.map((g) => `± ${g.tolerance} °C (for ${joinWithAnd(g.points)} °C)`));
  text.push(`The acceptance criteria of the calibration is the deviation between reference equipment reading and that of the ${equipment} should be within ${criteria}.`);
  const points = joinWithAnd(sps.map((s) => `${signed(s.setpoint)}°C`));
  const definedBy = profile.pointsDefinedBy;
  if (sps.length === 1) {
    text.push(`The calibration by comparison method was carried at the temperature set point of ${points} for ${duration}.${definedBy ? ` This calibration temperature set point was defined by ${definedBy}.` : ''}`);
  } else {
    text.push(`The calibration by comparison method was carried at ${sps.length} different temperature set points, namely ${points} for ${duration}.${definedBy ? ` These ${sps.length} calibration temperature set points were defined by ${definedBy}.` : ''}`);
  }
  return text;
}

/**
 * Vacuum oven results text in the wording of VOL98, with a full stop and the correction sentence added
 * (user, 31 Dec 2026), like the drying oven reports:
 *   "The results of the comparison between Reference Equipment and oven sensor values are within
 *    ± 5 °C (set point 35 °C) and ± 2 °C (set points 50 and 110 °C) (acceptance temperature deviation)"
 * Printed only when every reading in every window is within tolerance (same rule as the drying oven).
 */
export function vacuumResultsText(job, setPoints, profile) {
  const base = defaultResultsText(job, setPoints, profile);
  const passed = setPoints.length > 0 && setPoints.every((s) => s.result.ready && s.result.readingsOutsideTolerance === 0);
  if (!passed) return base;
  const groups = byTolerance(setPoints.map((s) => s.setPoint));
  const within = groups.length === 1
    ? `± ${groups[0].tolerance} °C`
    : joinWithAnd(groups.map((g) => `± ${g.tolerance} °C (set point${g.points.length === 1 ? '' : 's'} ${joinWithAnd(g.points)} °C)`));
  return { paragraphs: [`The results of the comparison between Reference Equipment and oven sensor values are within ${within} (acceptance temperature deviation). The correction of reference equipment has been applied.`], warnings: base.warnings };
}

/** "± 1" for one tolerance shared by all set points; "± 1, ± 2" otherwise. */
function toleranceText(setPoints) {
  const unique = [...new Set(setPoints.map((s) => String(s.tolerance)))];
  return unique.map((t) => `± ${t}`).join(', ');
}

/**
 * Water bath method text in the exact wording of the Asia GMP water bath report template
 * (Cal_Report_WBK72.docx). Only the tolerance and the set points come from the job.
 * Degree sign "°C" as everywhere in the app (the template mixes "°C" and "˚C").
 *   "This is an on-site calibration between Temperature sensor and Temperature display sensor."
 *   "Temperature readings from the reference standard and corresponding Temperature values recorded
 *    by the Temperature display sensor are compared."
 *   "The acceptance criteria of the calibration is the deviation between reference equipment reading
 *    and that of the Temperature display sensor should be within ± 1°C."
 *   "The calibration by comparison method was carried at 3 different temperature set points, namely
 *    +30°C, +50°C and +70°C. These 3 calibration temperature set points were defined by MSD."
 */
export function waterBathMethodText(job, profile) {
  const sps = job.setPoints;
  const text = [
    'This is an on-site calibration between Temperature sensor and Temperature display sensor.',
    'Temperature readings from the reference standard and corresponding Temperature values recorded by the Temperature display sensor are compared.',
  ];
  if (sps.length === 0) return text;
  text.push(`The acceptance criteria of the calibration is the deviation between reference equipment reading and that of the Temperature display sensor should be within ${toleranceText(sps)}°C.`);
  const points = joinWithAnd(sps.map((s) => `${signed(s.setpoint)}°C`));
  const definedBy = profile.pointsDefinedBy;
  if (sps.length === 1) {
    text.push(`The calibration by comparison method was carried at the temperature set point of ${points}.${definedBy ? ` This calibration temperature set point was defined by ${definedBy}.` : ''}`);
  } else {
    text.push(`The calibration by comparison method was carried at ${sps.length} different temperature set points, namely ${points}.${definedBy ? ` These ${sps.length} calibration temperature set points were defined by ${definedBy}.` : ''}`);
  }
  return text;
}

/**
 * Water bath results statement, exact template wording (no full stop in the template):
 *   "The results of the comparison between Reference Equipment and Temperature display sensor values
 *    are within ± 1°C (acceptance temperature deviation)"
 * Printed only when every reading of every set point is within tolerance; otherwise no claim
 * is made and the reviewer is warned.
 */
export function waterBathResultsText(setPoints) {
  const warnings = [];
  const neutral = 'The reference and display readings for each set point are shown below.';
  if (setPoints.length === 0) return { paragraphs: [], warnings };
  if (setPoints.some((s) => !s.result.ready)) return { paragraphs: [neutral], warnings };
  const failing = setPoints.filter((s) => !s.result.allWithin);
  for (const { setPoint, result } of failing) {
    warnings.push(`Set point ${setPoint.setpoint} °C: ${result.outside} reading${result.outside === 1 ? '' : 's'} outside ± ${setPoint.tolerance} °C (largest deviation ${result.largestDeviation} °C), so the report does not state that the results are within tolerance.`);
  }
  if (failing.length > 0) return { paragraphs: [neutral], warnings };
  return {
    paragraphs: [`The results of the comparison between Reference Equipment and Temperature display sensor values are within ${toleranceText(setPoints.map((s) => s.setPoint))}°C (acceptance temperature deviation)`],
    warnings,
  };
}
