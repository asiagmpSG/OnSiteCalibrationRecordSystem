import { APPROVER_ROLES, hasFullAccess } from '../auth/auth.js';
import { loadSetPointReadings, setPointResults, recordingSeconds } from '../jobs/readings.js';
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

  for (const setPoint of job.setPoints) {
    const label = `Set point ${setPoint.setpoint} °C`;
    if (!setPoint.referenceId) {
      warnings.push(`${label}: no reference instrument chosen.`);
      continue;
    }
    const reference = await store.getReference(setPoint.referenceId);
    if (!reference) {
      warnings.push(`${label}: reference instrument ${setPoint.referenceId} not found.`);
      continue;
    }
    if (!references.some((r) => r.id === reference.id)) references.push(reference);

    const loaded = await loadSetPointReadings(store, job, setPoint, reference);
    const result = setPointResults(profile, setPoint, loaded, recordingSeconds(job, profile));
    setPoints.push({ setPoint, reference, result });

    if (!result.ready) {
      warnings.push(`${label}: ${result.reason}`);
    }
    for (const issue of [...(result.importIssues ?? []), ...(result.issues ?? [])]) {
      if (issue.severity !== 'info') warnings.push(`${label}: ${issue.message}`);
    }
  }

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

  const generatedResults = defaultResultsText(job, setPoints, profile);
  warnings.push(...generatedResults.warnings);

  return {
    job,
    signers,
    profile,
    references,
    setPoints,
    // The engineer's own text, if entered, replaces the generated text.
    // Always the generated text in the issued wording (user decision: no hand-edited report text).
    methodParagraphs: defaultMethodText(job, profile, references),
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
    warnings.push(`Set point ${setPoint.setpoint} °C: ${n} reading${n === 1 ? '' : 's'} outside ± ${setPoint.tolerance} °C (largest deviation ${result.exact.largestDeviation} °C). ${profile.procedure ?? 'The procedure'} requires all recorded temperatures to be within tolerance, so the report does not state that the results are within tolerance.`);
  }
  if (outside.length > 0) return { paragraphs: [neutral], warnings };

  const tolerances = joinWithAnd(setPoints.map((s) => `± ${s.setPoint.tolerance}`));
  const sentence = setPoints.length === 1
    ? `The results of the comparison between Reference Equipment and oven sensor values are within ${tolerances} °C (acceptance temperature deviation).`
    : `The results of the comparison between Reference Equipment and oven sensor values are within ${tolerances} °C respectively (acceptance temperature deviation).`;
  return { paragraphs: [`${sentence} The correction of reference equipment has been applied.`], warnings };
}
