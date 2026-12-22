/**
 * Brings the reference instruments up to date from their calibration certificates.
 *
 *   npm run db:import-references
 *   npm run db:import-references -- D:\other\reference-certs
 *
 * Reads apps/api/seed-data/reference-certs/references.json and the certificate pages in
 * apps/api/seed-data/reference-certs/<code>/page-1.jpg, page-2.jpg …
 *
 * For each instrument (CR001 …):
 * - Finds its row in the lab's reference list: same code (CR001), else the same serial number
 *   (in either order, "20500979 / 5201762" = "5201762/20500979", also when written inside the
 *   name), else its old letter code (A–H). Not found: added.
 * - Sets code, name ("CR001 Fluke …"), model, serial, certificate number, lab and due date
 *   exactly as on the certificate. The import format, channel and method wording already set
 *   in the app are kept; a new instrument gets the one in the list.
 * - Certificate pages: when the certificate number has changed (or there are no pages yet), the
 *   old pages are marked removed (kept in the database) and the new pages are added.
 *   Unchanged certificate: pages left as they are.
 * Running it again changes nothing. Nothing is deleted.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createPool } from '../src/db/pool.js';

const dir = path.resolve(process.argv[2] ?? fileURLToPath(new URL('../seed-data/reference-certs', import.meta.url)));
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');

/** Serial number parts, any order: "20500979 / 5201762" → ["20500979", "5201762"]. */
const parts = (serial) => String(serial ?? '').toLowerCase().split(/[/,]/).map((p) => p.replace(/\s+/g, '').replace(/\(.*\)/, '')).filter(Boolean).sort();
function sameSerial(a, b) {
  const pa = parts(a);
  const pb = parts(b);
  return pa.length > 0 && pa.length === pb.length && pa.every((p, i) => p === pb[i]);
}
/** Every serial part appears in the text (e.g. "Rotronic … (S/N: 5201762/20500979)"). */
const serialInText = (serial, text) => {
  const t = String(text ?? '').toLowerCase().replace(/\s+/g, '');
  return parts(serial).length > 0 && parts(serial).every((p) => t.includes(p));
};

const pool = createPool();
const q = async (sql, params) => (await pool.query(sql, params)).rows;
const log = [];
const warnings = [];

try {
  const { references } = JSON.parse(await fs.readFile(path.join(dir, 'references.json'), 'utf8'));
  console.log(`Reading ${dir} (${references.length} instruments)`);
  const today = new Date().toISOString().slice(0, 10);

  for (const ref of references) {
    const rows = await q(`SELECT id, code, description, serial_no, cert_no FROM reference_standards ORDER BY id`);
    const byCode = rows.filter((r) => r.code === ref.code);
    const bySerial = rows.filter((r) => sameSerial(r.serial_no, ref.serialNo) || (!r.serial_no && serialInText(ref.serialNo, r.description)));
    const byLetter = ref.letter ? rows.filter((r) => r.code === ref.letter) : [];
    const found = byCode[0] ?? bySerial[0] ?? byLetter[0] ?? null;
    const others = [...new Set([...byCode, ...bySerial, ...byLetter])].filter((r) => r !== found);
    if (others.length) {
      warnings.push(`${ref.code}: also looks like ${others.map((r) => `"${r.description}" (code ${r.code})`).join(', ')} — possibly a duplicate; check the Reference instruments page.`);
    }

    const name = `${ref.code} ${ref.name}`;
    let id;
    if (found) {
      id = found.id;
      await q(`UPDATE reference_standards SET code = $2, description = $3, model = $4, serial_no = $5, cert_no = $6, calibration_lab = $7, cal_due = $8, active = true WHERE id = $1`,
        [id, ref.code, name, ref.model, ref.serialNo, ref.certificateNo, ref.calibrationLab, ref.dueDate]);
      log.push(`${ref.code}: updated (was "${found.description}", code ${found.code})`);
    } else {
      [{ id }] = await q(`INSERT INTO reference_standards (code, description, model, serial_no, cert_no, calibration_lab, cal_due) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [ref.code, name, ref.model, ref.serialNo, ref.certificateNo, ref.calibrationLab, ref.dueDate]);
      log.push(`${ref.code}: added`);
    }
    // Import format etc.: keep what the app already has; a new instrument gets the list's.
    await q(`INSERT INTO osc_reference_settings (reference_id, import_format) VALUES ($1, $2)
             ON CONFLICT (reference_id) DO UPDATE SET import_format = CASE WHEN osc_reference_settings.import_format = '' THEN $2 ELSE osc_reference_settings.import_format END`,
      [id, ref.importFormat]);

    // Certificate pages
    const current = await q(`SELECT stored_name FROM osc_reference_images WHERE reference_id = $1 AND NOT removed`, [id]);
    const certChanged = !found || found.cert_no !== ref.certificateNo;
    if (certChanged || current.length === 0) {
      const files = (await fs.readdir(path.join(dir, ref.code))).filter((f) => /^page-\d+\.jpe?g$/i.test(f))
        .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
      await q(`UPDATE osc_reference_images SET removed = true WHERE reference_id = $1`, [id]);
      let position = (await q(`SELECT COALESCE(MAX(position), 0) AS p FROM osc_reference_images WHERE reference_id = $1`, [id]))[0].p;
      for (const file of files) {
        const buffer = await fs.readFile(path.join(dir, ref.code, file));
        position += 1;
        const storedName = `${ref.certificateNo.replace(/[^\w.-]/g, '_')}_${file}`;
        await q(`INSERT INTO osc_reference_images (reference_id, stored_name, original_name, mime, sha256, size_bytes, content, position)
                 VALUES ($1, $2, $3, 'image/jpeg', $4, $5, $6, $7)
                 ON CONFLICT (reference_id, stored_name) DO UPDATE SET removed = false, position = $7`,
          [id, storedName, `${ref.certificateNo} ${file}`, sha256(buffer), buffer.length, buffer, position]);
      }
      log[log.length - 1] += `, ${files.length} certificate page${files.length === 1 ? '' : 's'}${current.length ? ' (old pages kept, marked removed)' : ''}`;
    } else {
      log[log.length - 1] += ', certificate unchanged';
    }

    if (!ref.dueDate) warnings.push(`${ref.code}: the certificate states no due date — enter the recalibration date on the Reference instruments page if Asia GMP has one.`);
    else if (ref.dueDate < today) warnings.push(`${ref.code}: certificate ${ref.certificateNo} was due on ${ref.dueDate} — expired.`);
  }

  console.log(log.join('\n'));
  if (warnings.length) console.log(`\nCheck these:\n- ${warnings.join('\n- ')}`);
} catch (err) {
  console.error(`Import stopped: ${err.message}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
