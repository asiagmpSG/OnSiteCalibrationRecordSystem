/**
 * The full request body for saving a job, built from the stored job.
 * Each step of the job page changes only its own fields and sends the rest unchanged,
 * so saving one step never wipes another step's fields.
 */
export function jobToBody(job, changes = {}) {
  return {
    equipmentId: job.equipmentId ?? '',
    reportNo: job.reportNo,
    jobNo: job.jobNo,
    customer: job.customer,
    equipment: job.equipment,
    calibrationDate: job.calibrationDate ?? '',
    recalibrationDate: job.recalibrationDate ?? '',
    engineer: job.engineer,
    approvingOfficer: job.approvingOfficer,
    engineerId: job.engineerId ?? '',
    approvingOfficerId: job.approvingOfficerId ?? '',
    recordingHours: job.recordingHours ?? null,
    methodText: job.methodText ?? '',
    resultsText: job.resultsText ?? '',
    ...changes,
  };
}
