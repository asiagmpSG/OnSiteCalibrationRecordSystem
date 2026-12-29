import path from 'node:path';
import crypto from 'node:crypto';
import { badRequest } from './lib/errors.js';

/**
 * Database storage (Postgres, a Neon branch of the calibration lab database).
 * The only module that reads or writes saved data. Routes call the same functions as
 * before, when data was kept in JSON files.
 *
 * The lab system's tables we reuse:
 *   employees            name (printed on reports), known_as (short name), signature_image (current, data URL)
 *   customers            customer name, address, email
 *   reference_standards  reference instruments (+ serial_no, model, calibration_lab added by us)
 * Our own tables (osc_): see migrations/001_osc_tables.sql.
 *
 * Ids: our own records keep text ids (eq-1a2b3c4d, job-…). Rows of the lab's tables get
 * "emp-<number>" and "ref-<number>" from their numeric id.
 */

const ID_PATTERN = /^(ref|job|sp|eq|emp|img)-([0-9a-f]{8}|[1-9][0-9]{0,8})$/;

export function newId(prefix) {
  return `${prefix}-${crypto.randomBytes(4).toString('hex')}`;
}

export function isValidId(id) {
  return typeof id === 'string' && ID_PATTERN.test(id);
}

/** Numeric id of a lab table row ("emp-12" → 12); null for anything else (e.g. an id not saved yet). */
export function numericId(id, prefix) {
  const m = typeof id === 'string' ? new RegExp(`^${prefix}-([1-9][0-9]{0,8})$`).exec(id) : null;
  return m ? Number(m[1]) : null;
}

/** Keep letters, digits, spaces, dot, dash, underscore and brackets; drop anything else. */
function safeFileName(name) {
  const base = path.basename(name ?? 'file').replace(/[^\w .()-]/g, '_').trim();
  return base === '' || base.startsWith('.') ? `file${base}` : base;
}

const sha256 = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');

/** Image type from the first bytes (PNG or JPEG); the uploader's claimed type is not trusted. */
function imageMime(buffer) {
  if (buffer.length > 3 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return 'image/png';
  if (buffer.length > 2 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  return null;
}

const extensionFor = (mime) => (mime === 'image/png' ? 'png' : 'jpg');

/** File details for a new upload: a unique stored name, as the file storage used to give. */
function fileMeta(buffer, originalName) {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '');
  const storedName = `${stamp}_${crypto.randomBytes(2).toString('hex')}_${safeFileName(originalName)}`;
  return {
    storedName,
    originalName: originalName ?? storedName,
    sha256: sha256(buffer),
    sizeBytes: buffer.length,
    uploadedAt: new Date().toISOString(),
  };
}

/** A data URL ("data:image/png;base64,…") as bytes and type; null if it isn't one. */
function decodeDataUrl(dataUrl) {
  const m = typeof dataUrl === 'string' ? /^data:(image\/(?:png|jpeg));base64,(.+)$/s.exec(dataUrl) : null;
  return m ? { mime: m[1], buffer: Buffer.from(m[2], 'base64') } : null;
}

/** Signature details of an employee's current image. The stored name is its fingerprint. */
function signatureMeta(dataUrl, updatedAt) {
  const image = decodeDataUrl(dataUrl);
  if (!image) return null;
  const hash = sha256(image.buffer);
  const storedName = `${hash}.${extensionFor(image.mime)}`;
  return { storedName, originalName: storedName, sha256: hash, sizeBytes: image.buffer.length, uploadedAt: updatedAt ? new Date(updatedAt).toISOString() : null };
}

const iso = (value) => (value ? new Date(value).toISOString() : null);

/** Unique-value clash (e.g. an employee code or reference code already used) → a clear 400 error. */
async function friendly(promise, message) {
  try {
    return await promise;
  } catch (err) {
    if (err.code === '23505') throw badRequest(message);
    throw err;
  }
}

export function createStore(pool) {
  const q = async (sql, params) => (await pool.query(sql, params)).rows;

  // ---- Employees (lab table) ----

  // Each employee with their login's role, if they have an active login (lab users table).
  // The lab system keeps each signature as a long image text (often 0.5 MB or more) in the employees
  // table. Lists only fetch its short fingerprint (md5); the signature details are worked out once per
  // image and remembered, so pages don't download every signature each time (speed fix, 29 Dec 2026).
  const EMPLOYEE_SQL = `SELECT e.id, e.employee_code, e.name, e.known_as, md5(e.signature_image) AS signature_md5, e.signature_updated_at, e.active, u.role
    FROM employees e LEFT JOIN users u ON u.employee_id = e.id AND u.active`;
  const signatureCache = new Map(); // md5 of the image text -> signature details (or null)

  /** Employees from EMPLOYEE_SQL rows, fetching a signature image only the first time it is seen. */
  async function toEmployees(rows) {
    const missing = rows.filter((r) => r.signature_md5 && !signatureCache.has(r.signature_md5)).map((r) => r.id);
    if (missing.length) {
      const images = await q(`SELECT id, md5(signature_image) AS signature_md5, signature_image FROM employees WHERE id = ANY($1)`, [missing]);
      for (const img of images) signatureCache.set(img.signature_md5, signatureMeta(img.signature_image, null));
    }
    return rows.map(toEmployee);
  }

  function toEmployee(row) {
    return {
      id: `emp-${row.id}`,
      code: row.employee_code,
      name: row.known_as || row.name,   // short name for the screens
      reportName: row.name,             // printed on reports
      active: row.active,
      role: row.role ?? null,           // login role (intern, engineer, head, management, hr); null = no login
      signature: signatureFor(row),
      createdAt: null,
      updatedAt: iso(row.signature_updated_at),
    };
  }

  function signatureFor(row) {
    const meta = row.signature_md5 ? signatureCache.get(row.signature_md5) : null;
    return meta ? { ...meta, uploadedAt: iso(row.signature_updated_at) } : null;
  }

  async function storeSignatureImage(buffer, mime) {
    const hash = sha256(buffer);
    await q(`INSERT INTO osc_signature_images (sha256, mime, content) VALUES ($1, $2, $3) ON CONFLICT (sha256) DO NOTHING`, [hash, mime, buffer]);
    return hash;
  }

  // ---- Reference instruments (lab table + our settings and images) ----

  const REFERENCE_SQL = `SELECT r.id, r.code, r.description, r.cert_no, r.cal_due, r.serial_no, r.model, r.calibration_lab,
      s.import_format, s.channel, s.date_format, s.method_label, s.created_at, s.updated_at
    FROM reference_standards r LEFT JOIN osc_reference_settings s ON s.reference_id = r.id`;

  async function toReferences(rows) {
    if (rows.length === 0) return [];
    const images = await q(
      `SELECT reference_id, stored_name, original_name, sha256, size_bytes, uploaded_at FROM osc_reference_images
       WHERE reference_id = ANY($1) AND NOT removed ORDER BY position, id`, [rows.map((r) => r.id)]);
    return rows.map((r) => ({
      id: `ref-${r.id}`,
      code: r.code,
      name: r.description,
      model: r.model,
      serialNo: r.serial_no,
      certificateNo: r.cert_no ?? '',
      calibrationLab: r.calibration_lab,
      dueDate: r.cal_due,
      importFormat: r.import_format ?? '',
      channel: r.channel ?? '',
      dateFormat: r.date_format || 'MM-DD-YY',
      methodLabel: r.method_label ?? '',
      certificateImages: images.filter((i) => i.reference_id === r.id).map((i) => ({
        storedName: i.stored_name, originalName: i.original_name, sha256: i.sha256, sizeBytes: i.size_bytes, uploadedAt: iso(i.uploaded_at),
      })),
      createdAt: iso(r.created_at),
      updatedAt: iso(r.updated_at),
    }));
  }

  // ---- Equipment (ours, linked to the lab's customers) ----

  const EQUIPMENT_SQL = `SELECT e.*, c.name AS customer_name, c.address AS customer_address, c.email AS customer_email
    FROM osc_equipment e JOIN customers c ON c.id = e.customer_id`;

  const toEquipment = (row) => ({
    id: row.id,
    profile: row.profile,
    customer: {
      name: row.customer_name,
      addressLines: String(row.customer_address ?? '').split('\n').map((l) => l.trim()).filter(Boolean),
      email: row.customer_email ?? '',
    },
    name: row.name,
    tag: row.tag,
    manufacturer: row.manufacturer,
    model: row.model,
    serialNo: row.serial_no,
    location: row.location,
    // [{ setpoint, tolerance }] for equipment whose own set points are used (water baths)
    setPoints: row.set_points ?? [],
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  });

  /** The lab customer with this name (any letter case); created if there is none. Address / email updated when given. */
  async function customerId(customer) {
    const address = (customer.addressLines ?? []).join('\n');
    const found = await q(`SELECT id FROM customers WHERE lower(trim(name)) = lower(trim($1)) ORDER BY id LIMIT 1`, [customer.name]);
    if (found.length) {
      await q(`UPDATE customers SET address = CASE WHEN $2 <> '' THEN $2 ELSE address END,
                                  email   = CASE WHEN $3 <> '' THEN $3 ELSE email END WHERE id = $1`,
        [found[0].id, address, customer.email ?? '']);
      return found[0].id;
    }
    const [row] = await q(`INSERT INTO customers (name, address, email) VALUES ($1, $2, $3) RETURNING id`, [customer.name.trim(), address, customer.email ?? '']);
    return row.id;
  }

  return {
    pool,

    // Customer equipment register
    async listEquipment() {
      return (await q(EQUIPMENT_SQL)).map(toEquipment);
    },
    async hasEquipmentFile() {
      return (await q(`SELECT EXISTS (SELECT 1 FROM osc_equipment) AS any`))[0].any;
    },
    async getEquipment(id) {
      const rows = await q(`${EQUIPMENT_SQL} WHERE e.id = $1`, [id]);
      return rows.length ? toEquipment(rows[0]) : null;
    },
    async saveEquipment(item) {
      const cid = await customerId(item.customer);
      await q(`INSERT INTO osc_equipment (id, customer_id, profile, name, tag, manufacturer, model, serial_no, location, set_points, created_at, updated_at)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, COALESCE($11::timestamptz, NOW()), NOW())
               ON CONFLICT (id) DO UPDATE SET customer_id = $2, profile = $3, name = $4, tag = $5, manufacturer = $6,
                 model = $7, serial_no = $8, location = $9, set_points = $10, updated_at = NOW()`,
        [item.id, cid, item.profile, item.name, item.tag, item.manufacturer ?? '', item.model ?? '', item.serialNo ?? '', item.location ?? '',
          JSON.stringify(item.setPoints ?? []), item.createdAt ?? null]);
      return this.getEquipment(item.id);
    },

    // Reference instruments
    async listReferences() {
      return toReferences(await q(`${REFERENCE_SQL} WHERE r.active ORDER BY r.description, r.id`));
    },
    async getReference(id) {
      const n = numericId(id, 'ref');
      if (n === null) return null;
      return (await toReferences(await q(`${REFERENCE_SQL} WHERE r.id = $1`, [n])))[0] ?? null;
    },
    /** Insert or update. Code left empty = the serial number. Images: those not in the list are marked removed. */
    async saveReference(reference) {
      let n = numericId(reference.id, 'ref');
      const code = (reference.code ?? '').trim();
      const values = [reference.name, reference.certificateNo ?? '', reference.dueDate || null, reference.serialNo ?? '', reference.model ?? '', reference.calibrationLab ?? ''];
      const clash = `Reference code "${code || reference.serialNo}" is already used by another reference instrument.`;
      if (n !== null && (await q('SELECT 1 FROM reference_standards WHERE id = $1', [n])).length) {
        await friendly(q(`UPDATE reference_standards SET description = $2, cert_no = $3, cal_due = $4, serial_no = $5, model = $6, calibration_lab = $7,
                            code = CASE WHEN $8 <> '' THEN $8 ELSE code END WHERE id = $1`, [n, ...values, code]), clash);
      } else {
        const [row] = await friendly(q(`INSERT INTO reference_standards (description, cert_no, cal_due, serial_no, model, calibration_lab, code)
                                        VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`, [...values, code || reference.serialNo]), clash);
        n = row.id;
      }
      await q(`INSERT INTO osc_reference_settings (reference_id, import_format, channel, date_format, method_label)
               VALUES ($1, $2, $3, $4, $5)
               ON CONFLICT (reference_id) DO UPDATE SET import_format = $2, channel = $3, date_format = $4, method_label = $5, updated_at = NOW()`,
        [n, reference.importFormat ?? '', reference.channel ?? '', reference.dateFormat ?? 'MM-DD-YY', reference.methodLabel ?? '']);
      const keep = (reference.certificateImages ?? []).map((i) => i.storedName);
      await q(`UPDATE osc_reference_images SET removed = NOT (stored_name = ANY($2)) WHERE reference_id = $1`, [n, keep]);
      return this.getReference(`ref-${n}`);
    },
    async saveReferenceImage(id, buffer, originalName) {
      const n = numericId(id, 'ref');
      const meta = fileMeta(buffer, originalName);
      await q(`INSERT INTO osc_reference_images (reference_id, stored_name, original_name, mime, sha256, size_bytes, content, position)
               VALUES ($1, $2, $3, $4, $5, $6, $7, (SELECT COALESCE(MAX(position), 0) + 1 FROM osc_reference_images WHERE reference_id = $1))`,
        [n, meta.storedName, meta.originalName, imageMime(buffer) ?? 'application/octet-stream', meta.sha256, meta.sizeBytes, buffer]);
      return meta;
    },
    /** A certificate image's bytes and type, or null. */
    async readReferenceImage(id, storedName) {
      const rows = await q(`SELECT mime, content FROM osc_reference_images WHERE reference_id = $1 AND stored_name = $2`, [numericId(id, 'ref'), storedName]);
      return rows.length ? { mime: rows[0].mime, buffer: rows[0].content } : null;
    },

    // Employees (calibration engineers, approving officers) and their signature images
    async listEmployees() {
      return toEmployees(await q(`${EMPLOYEE_SQL} WHERE e.active ORDER BY COALESCE(NULLIF(e.known_as, ''), e.name)`));
    },
    async getEmployee(id) {
      const n = numericId(id, 'emp');
      if (n === null) return null;
      const rows = await q(`${EMPLOYEE_SQL} WHERE e.id = $1`, [n]);
      return rows.length ? (await toEmployees(rows))[0] : null;
    },
    /** Insert (needs a unique employee code) or update the names. The signature is saved separately. */
    async saveEmployee(employee) {
      const knownAs = employee.name && employee.name !== employee.reportName ? employee.name : '';
      const n = numericId(employee.id, 'emp');
      if (n !== null && (await q('SELECT 1 FROM employees WHERE id = $1', [n])).length) {
        await q(`UPDATE employees SET name = $2, known_as = $3 WHERE id = $1`, [n, employee.reportName, knownAs]);
        return this.getEmployee(employee.id);
      }
      if (!employee.code) throw badRequest('"code" (employee code) is required.');
      const [row] = await friendly(
        q(`INSERT INTO employees (employee_code, name, known_as, department, position) VALUES ($1, $2, $3, '', '') RETURNING id`,
          [employee.code, employee.reportName, knownAs]),
        `Employee code "${employee.code}" is already used.`);
      return this.getEmployee(`emp-${row.id}`);
    },
    /** New current signature: saved on the employee (as the lab system keeps it) and kept for signed reports. */
    async saveEmployeeSignature(id, buffer) {
      const mime = imageMime(buffer);
      if (!mime) throw badRequest('The signature must be a PNG or JPEG image.');
      await storeSignatureImage(buffer, mime);
      await q(`UPDATE employees SET signature_image = $2, signature_updated_at = NOW() WHERE id = $1`,
        [numericId(id, 'emp'), `data:${mime};base64,${buffer.toString('base64')}`]);
      return (await this.getEmployee(id)).signature;
    },
    /** Keep a copy of the employee's current signature (called when they sign a report). */
    async keepEmployeeSignature(employee) {
      const rows = await q(`SELECT signature_image FROM employees WHERE id = $1`, [numericId(employee.id, 'emp')]);
      const image = decodeDataUrl(rows[0]?.signature_image);
      if (image) await storeSignatureImage(image.buffer, image.mime);
    },
    /** A signature image (current or earlier) by its stored name "<sha256>.<ext>", or null. */
    async readEmployeeSignature(id, storedName) {
      const hash = String(storedName).split('.')[0];
      const rows = await q(`SELECT mime, content FROM osc_signature_images WHERE sha256 = $1`, [hash]);
      if (rows.length) return { mime: rows[0].mime, buffer: rows[0].content };
      const current = await q(`SELECT signature_image FROM employees WHERE id = $1`, [numericId(id, 'emp')]);
      const image = decodeDataUrl(current[0]?.signature_image);
      return image && sha256(image.buffer) === hash ? image : null;
    },

    // Logins (lab users table: one login per employee; sign in with the work email or the username)
    async findLogins(login) {
      return q(`SELECT u.id, u.username, u.password_hash, u.role, u.active, e.id AS employee_id,
                       COALESCE(NULLIF(e.known_as, ''), e.name) AS name, e.name AS full_name, e.active AS employee_active
                FROM users u JOIN employees e ON e.id = u.employee_id
                WHERE ($1 LIKE '%@%' AND lower(e.email) = $1) OR lower(u.username) = $1`, [login]);
    },
    async passwordHash(userId) {
      const rows = await q(`SELECT password_hash FROM users WHERE id = $1 AND active`, [userId]);
      return rows[0]?.password_hash ?? null;
    },
    async touchLogin(userId) {
      await q(`UPDATE users SET last_login_at = NOW() WHERE id = $1`, [userId]);
    },

    // Jobs
    async listJobs() {
      return (await q(`SELECT data FROM osc_jobs ORDER BY created_at DESC`)).map((r) => r.data);
    },
    async getJob(id) {
      if (!isValidId(id)) return null;
      const rows = await q(`SELECT data FROM osc_jobs WHERE id = $1`, [id]);
      return rows.length ? rows[0].data : null;
    },
    async saveJob(job) {
      const equipment = job.equipmentId ? await q('SELECT 1 FROM osc_equipment WHERE id = $1', [job.equipmentId]) : [];
      await q(`INSERT INTO osc_jobs (id, equipment_id, profile, report_no, job_no, calibration_date, engineer_employee_id, approver_employee_id, data, created_at, updated_at)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, COALESCE($10::timestamptz, NOW()), COALESCE($11::timestamptz, NOW()))
               ON CONFLICT (id) DO UPDATE SET equipment_id = $2, profile = $3, report_no = $4, job_no = $5, calibration_date = $6,
                 engineer_employee_id = $7, approver_employee_id = $8, data = $9, updated_at = COALESCE($11::timestamptz, NOW())`,
        [job.id, equipment.length ? job.equipmentId : null, job.profile ?? '', job.reportNo ?? '', job.jobNo ?? '', job.calibrationDate || null,
          numericId(job.engineerId, 'emp'), numericId(job.approvingOfficerId, 'emp'), JSON.stringify(job), job.createdAt ?? null, job.updatedAt ?? null]);
      return job;
    },
    async saveJobFile(jobId, buffer, originalName) {
      const meta = fileMeta(buffer, originalName);
      await q(`INSERT INTO osc_job_files (job_id, stored_name, original_name, sha256, size_bytes, content, uploaded_at)
               VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [jobId, meta.storedName, meta.originalName, meta.sha256, meta.sizeBytes, buffer, meta.uploadedAt]);
      return meta;
    },
    // Service reports (one per job) and their photos
    async getServiceReport(jobId) {
      if (!isValidId(jobId)) return null;
      const rows = await q(`SELECT data FROM osc_service_reports WHERE job_id = $1`, [jobId]);
      return rows.length ? rows[0].data : null;
    },
    async saveServiceReport(jobId, report) {
      await q(`INSERT INTO osc_service_reports (job_id, data) VALUES ($1, $2)
               ON CONFLICT (job_id) DO UPDATE SET data = $2, updated_at = NOW()`, [jobId, JSON.stringify(report)]);
      return report;
    },
    async getPmCheck(jobId) {
      if (!isValidId(jobId)) return null;
      const rows = await q(`SELECT data FROM osc_pm_checks WHERE job_id = $1`, [jobId]);
      return rows.length ? rows[0].data : null;
    },
    async savePmCheck(jobId, pm) {
      await q(`INSERT INTO osc_pm_checks (job_id, data) VALUES ($1, $2)
               ON CONFLICT (job_id) DO UPDATE SET data = $2, updated_at = NOW()`, [jobId, JSON.stringify(pm)]);
      return pm;
    },
    async saveServiceImage(jobId, buffer, originalName, contentType) {
      const id = newId('img');
      await q(`INSERT INTO osc_service_report_images (id, job_id, original_name, content_type, sha256, size_bytes, content)
               VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [id, jobId, String(originalName ?? 'photo').slice(0, 200), contentType, sha256(buffer), buffer.length, buffer]);
      return { id };
    },
    async listServiceImageIds(jobId) {
      return (await q(`SELECT id FROM osc_service_report_images WHERE job_id = $1`, [jobId])).map((r) => r.id);
    },
    async readServiceImage(jobId, id) {
      if (!isValidId(id)) return null;
      const rows = await q(`SELECT content, content_type FROM osc_service_report_images WHERE job_id = $1 AND id = $2`, [jobId, id]);
      return rows.length ? { content: rows[0].content, contentType: rows[0].content_type } : null;
    },
    async readJobFile(jobId, storedName) {
      const rows = await q(`SELECT content FROM osc_job_files WHERE job_id = $1 AND stored_name = $2`, [jobId, storedName]);
      if (!rows.length) throw Object.assign(new Error(`Stored file ${storedName} not found.`), { code: 'ENOENT' });
      return rows[0].content;
    },
  };
}
