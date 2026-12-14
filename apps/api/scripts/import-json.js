/**
 * One-off: copies the data saved by the old file storage (apps/api/data) into the database.
 *
 *   npm run db:import-json                 (reads apps/api/data)
 *   npm run db:import-json -- D:\other\data
 *
 * - Equipment keeps its ids; customers are matched to the lab's customers by name (or added).
 * - Reference instruments are matched to the lab's reference_standards by serial number or
 *   certificate number, otherwise added (code = serial number). Certificate images are copied.
 * - Employees are matched to the lab's employees by name. Unmatched ones are listed and NOT added:
 *   add them on the Employees page and choose them on the job again.
 * - Jobs keep their ids, readings files are copied byte for byte, and signatures keep their images.
 * Running it again skips jobs and images that are already in the database.
 * Nothing in the data folder is changed or deleted.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { createPool } from '../src/db/pool.js';
import { createStore, numericId } from '../src/store.js';

const dataDir = path.resolve(process.argv[2] ?? fileURLToPath(new URL('../data', import.meta.url)));
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
const mimeOf = (b) => (b[0] === 0x89 && b[1] === 0x50 ? 'image/png' : b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' : null);

async function readJson(file, fallback) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch (err) { if (err.code === 'ENOENT') return fallback; throw err; }
}
async function readFileOrNull(file) {
  try { return await fs.readFile(file); } catch (err) { if (err.code === 'ENOENT') return null; throw err; }
}

const pool = createPool();
const store = createStore(pool);
const q = async (sql, params) => (await pool.query(sql, params)).rows;
const warnings = [];
const count = { equipment: 0, references: 0, referenceImages: 0, employees: 0, jobs: 0, jobFiles: 0, skippedJobs: 0 };

try {
  console.log(`Reading ${dataDir}`);

  // ---- Equipment ----
  // An oven already in the database under another id (e.g. added by the first server start) is reused.
  const eqMap = new Map(); // old id -> id in the database
  const inDb = await store.listEquipment();
  for (const item of await readJson(path.join(dataDir, 'equipment.json'), [])) {
    const same = inDb.find((e) => e.id !== item.id && e.tag === item.tag && e.customer.name.toLowerCase() === item.customer.name.toLowerCase());
    if (same) { eqMap.set(item.id, same.id); continue; }
    await store.saveEquipment(item);
    eqMap.set(item.id, item.id);
    count.equipment += 1;
  }

  // ---- Reference instruments ----
  const refMap = new Map(); // old id -> new id
  for (const ref of await readJson(path.join(dataDir, 'references.json'), [])) {
    const found = await q(
      `SELECT id FROM reference_standards
       WHERE ($1 <> '' AND lower(serial_no) = lower($1)) OR ($2 <> '' AND lower(cert_no) = lower($2)) ORDER BY id LIMIT 1`,
      [ref.serialNo ?? '', ref.certificateNo ?? '']);
    const target = found.length ? `ref-${found[0].id}` : ref.id;
    const existing = found.length ? await store.getReference(target) : null;
    const saved = await store.saveReference({ ...ref, id: target, code: existing?.code ?? '', certificateImages: existing?.certificateImages ?? [] });
    refMap.set(ref.id, saved.id);
    count.references += 1;

    const n = numericId(saved.id, 'ref');
    let position = existing?.certificateImages.length ?? 0;
    for (const image of ref.certificateImages ?? []) {
      const buffer = await readFileOrNull(path.join(dataDir, 'references', ref.id, image.storedName));
      if (!buffer) { warnings.push(`Certificate image missing: references/${ref.id}/${image.storedName}`); continue; }
      position += 1;
      const added = await q(
        `INSERT INTO osc_reference_images (reference_id, stored_name, original_name, mime, sha256, size_bytes, content, position, uploaded_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, COALESCE($9::timestamptz, NOW()))
         ON CONFLICT (reference_id, stored_name) DO NOTHING RETURNING id`,
        [n, image.storedName, image.originalName ?? image.storedName, mimeOf(buffer) ?? 'application/octet-stream', sha256(buffer), buffer.length, buffer, position, image.uploadedAt ?? null]);
      count.referenceImages += added.length;
    }
  }

  // ---- Employees ----
  const empMap = new Map(); // old id -> new id (or null)
  for (const emp of await readJson(path.join(dataDir, 'employees.json'), [])) {
    const found = await q(
      `SELECT id FROM employees WHERE lower(name) = lower($1) OR lower(name) = lower($2) OR (known_as <> '' AND lower(known_as) = lower($2))`,
      [emp.reportName ?? '', emp.name ?? '']);
    if (found.length !== 1) {
      warnings.push(`Employee "${emp.name}" (${emp.reportName}): ${found.length ? 'more than one' : 'no'} match in the employees table. Not imported.`);
      empMap.set(emp.id, null);
    } else {
      const target = `emp-${found[0].id}`;
      empMap.set(emp.id, target);
      count.employees += 1;
      // Every signature image this employee had, so signed reports keep theirs.
      let files = [];
      try { files = await fs.readdir(path.join(dataDir, 'employees', emp.id)); } catch { /* none */ }
      for (const file of files) {
        const buffer = await fs.readFile(path.join(dataDir, 'employees', emp.id, file));
        const mime = mimeOf(buffer);
        if (mime) await q(`INSERT INTO osc_signature_images (sha256, mime, content) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [sha256(buffer), mime, buffer]);
      }
      // Their current signature becomes the employee's signature if the employees table has none.
      const current = (await store.getEmployee(target)).signature;
      if (!current && emp.signature) {
        const buffer = await readFileOrNull(path.join(dataDir, 'employees', emp.id, emp.signature.storedName));
        if (buffer) await store.saveEmployeeSignature(target, buffer);
      }
    }
  }

  // ---- Jobs ----
  let jobIds = [];
  try { jobIds = await fs.readdir(path.join(dataDir, 'jobs')); } catch { /* none */ }
  for (const id of jobIds) {
    const job = await readJson(path.join(dataDir, 'jobs', id, 'job.json'), null);
    if (!job) continue;
    if (await store.getJob(job.id)) { count.skippedJobs += 1; continue; }

    if (job.equipmentId) job.equipmentId = eqMap.get(job.equipmentId) ?? job.equipmentId;
    for (const sp of job.setPoints ?? []) {
      if (sp.referenceId) sp.referenceId = refMap.get(sp.referenceId) ?? sp.referenceId;
    }
    for (const field of ['engineerId', 'approvingOfficerId']) {
      if (!job[field]) continue;
      const mapped = empMap.get(job[field]);
      if (!mapped) warnings.push(`Job ${job.id} (report ${job.reportNo}): ${field} not matched; the printed name stays, choose the employee again.`);
      job[field] = mapped ?? '';
    }
    for (const [role, sig] of Object.entries(job.signatures ?? {})) {
      const employeeId = empMap.get(sig.employeeId);
      const buffer = await readFileOrNull(path.join(dataDir, 'employees', sig.employeeId, sig.storedName ?? ''));
      const mime = buffer && mimeOf(buffer);
      if (!employeeId || !mime) {
        warnings.push(`Job ${job.id} (report ${job.reportNo}): ${role} signature not carried over (employee or image not found); sign again.`);
        delete job.signatures[role];
        continue;
      }
      await q(`INSERT INTO osc_signature_images (sha256, mime, content) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [sha256(buffer), mime, buffer]);
      job.signatures[role] = { ...sig, employeeId, storedName: `${sha256(buffer)}.${mime === 'image/png' ? 'png' : 'jpg'}`, sha256: sha256(buffer) };
    }

    await store.saveJob(job);
    count.jobs += 1;

    let files = [];
    try { files = await fs.readdir(path.join(dataDir, 'jobs', id, 'files')); } catch { /* none */ }
    for (const file of files) {
      const buffer = await fs.readFile(path.join(dataDir, 'jobs', id, 'files', file));
      const used = (job.setPoints ?? []).find((sp) => sp.data?.storedName === file)?.data;
      await q(`INSERT INTO osc_job_files (job_id, stored_name, original_name, sha256, size_bytes, content, uploaded_at)
               VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7::timestamptz, NOW())) ON CONFLICT DO NOTHING`,
        [job.id, file, used?.originalName ?? file, sha256(buffer), buffer.length, buffer, used?.uploadedAt ?? null]);
      count.jobFiles += 1;
    }
  }

  console.log(`Imported: ${count.equipment} equipment, ${count.references} reference instruments (${count.referenceImages} certificate images), `
    + `${count.employees} employees matched, ${count.jobs} jobs (${count.jobFiles} reading files). Already in the database: ${count.skippedJobs} jobs.`);
  if (warnings.length) console.log(`\nCheck these:\n- ${warnings.join('\n- ')}`);
} catch (err) {
  console.error(`Import stopped: ${err.message}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
