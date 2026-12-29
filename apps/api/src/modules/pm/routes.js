import { Router } from 'express';
import { pmParameterStatus } from '@agmp/calc-engine';
import { hasFullAccess, checkPassword } from '../auth/auth.js';
import { profiles } from '../../profiles/index.js';
import { badRequest, notFound, forbidden } from '../../lib/errors.js';
import { pmChecklists } from './checklists.js';
import { cleanPm, draftPm, missingForSigning } from './content.js';
import { renderPmHtml } from './render-pm.js';
import { serviceDates, suggestServiceNo, withPmLine } from '../service-reports/draft.js';

/**
 * PM checklist of a job (user request, 28 Dec 2026), for equipment types whose profile has one:
 *   GET    /api/jobs/:id/pm            saved checklist, or a new one (draft: true), with the list itself
 *   PUT    /api/jobs/:id/pm            save the answers
 *   POST   /api/jobs/:id/pm/signature  the job's engineer signs { password } once everything is answered
 *   DELETE /api/jobs/:id/pm/signature  remove the signature (to change the answers)
 *   GET    /api/jobs/:id/pm/report     the filled-in PM form as a printable page (Save as PDF)
 */
export function pmRoutes(store) {
  const router = Router();

  async function load(id) {
    const job = await store.getJob(id);
    if (!job) throw notFound(`Job ${id} not found.`);
    const profile = profiles[job.profile];
    const checklist = profile?.pm && pmChecklists[profile.pm.checklist];
    if (!checklist) throw notFound('This kind of equipment has no PM checklist.');
    const saved = await store.getPmCheck(job.id);
    let pm = saved;
    if (!pm) {
      const sr = await store.getServiceReport(job.id);
      const serviceNo = sr?.fields?.serviceNo || suggestServiceNo(serviceDates(job).first, job.engineer);
      pm = { ...draftPm(job, profile, checklist, serviceNo, sr?.fields?.customerName ?? ''), draft: true };
    }
    // Checklists saved before the header boxes existed.
    pm.fields = { ...Object.fromEntries(checklist.fields.map((f) => [f.key, ''])), ...(pm.fields ?? {}) };
    return { job, profile, checklist, pm };
  }
  function answer({ job, profile, checklist, pm }) {
    const eq = job.equipment ?? {};
    return {
      ...pm,
      status: Object.fromEntries(checklist.parameters.map((p) => [p.key, pmParameterStatus(pm.parameters[p.key])])),
      missing: missingForSigning(pm, checklist),
      checklist: { ...checklist, title: checklist.title(profile.equipmentName ?? eq.name ?? 'Equipment') },
      equipmentType: profile.pm.otherType,
      equipment: { name: eq.name ?? '', manufacturer: eq.manufacturer ?? '', model: eq.model ?? '', serialNo: eq.serialNo ?? '', tag: eq.tag ?? '' },
      customer: { name: job.customer?.name ?? '', address: (job.customer?.addressLines ?? []).join(', ') },
      engineerId: job.engineerId ?? null,
      engineer: job.engineer ?? '',
    };
  }

  router.get('/:id/pm', async (req, res) => {
    res.json(answer(await load(req.params.id)));
  });

  router.put('/:id/pm', async (req, res) => {
    const ctx = await load(req.params.id);
    if (ctx.pm.signature) throw badRequest('This PM checklist is signed. Remove the signature before changing it.');
    const pm = { ...cleanPm(req.body, ctx.checklist), signature: null, updatedAt: new Date().toISOString(), updatedBy: req.session.user.id };
    await store.savePmCheck(ctx.job.id, pm);
    res.json(answer({ ...ctx, pm }));
  });

  // Only the job's engineer, logged in as themselves, signs, after typing their password again.
  router.post('/:id/pm/signature', async (req, res) => {
    const ctx = await load(req.params.id);
    const { job, checklist } = ctx;
    const user = req.session.user;
    if (!job.engineerId) throw badRequest('Choose the calibration engineer in step 1 (Details) first.');
    if (user.employeeId !== job.engineerId) throw forbidden('Only the engineer chosen on this job can sign the PM checklist.');
    const missing = missingForSigning(ctx.pm, checklist);
    if (missing.length) throw badRequest(missing.join(' '));
    const employee = await store.getEmployee(job.engineerId);
    if (!employee?.signature) throw badRequest('There is no signature image for you yet. Add one on the Employees page.');
    const wrong = await checkPassword(store, user, req.body?.password);
    if (wrong) throw badRequest(wrong);
    const pm = { ...ctx.pm };
    delete pm.draft;
    await store.keepEmployeeSignature(employee);
    pm.signature = { employeeId: employee.id, name: employee.reportName, storedName: employee.signature.storedName, sha256: employee.signature.sha256, signedAt: new Date().toISOString(), userId: user.id };
    await store.savePmCheck(job.id, pm);
    // A service report already started: add "Preventive Maintenance carried out prior to Calibration".
    const sr = await store.getServiceReport(job.id);
    const updated = sr && withPmLine(sr);
    if (updated) await store.saveServiceReport(job.id, updated);
    res.json(answer({ ...ctx, pm }));
  });

  router.delete('/:id/pm/signature', async (req, res) => {
    const ctx = await load(req.params.id);
    const signed = ctx.pm.signature;
    if (!signed) throw notFound('The PM checklist is not signed.');
    if (signed.employeeId !== req.session.user.employeeId && !hasFullAccess(req.session.user)) {
      throw forbidden('Only the person who signed, or the Head Calibration Engineer or Management, can remove this signature.');
    }
    const pm = { ...ctx.pm, signature: null };
    await store.savePmCheck(ctx.job.id, pm);
    res.json(answer({ ...ctx, pm }));
  });

  router.get('/:id/pm/report', async (req, res) => {
    res.type('html').send(renderPmHtml(answer(await load(req.params.id))));
  });

  return router;
}
