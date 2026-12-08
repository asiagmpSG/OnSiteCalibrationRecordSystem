import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

/**
 * Local file storage. The only module that reads or writes the data folder.
 * Replacing this file is all that is needed to move to a database later.
 *
 *   data/
 *     equipment.json            customer equipment register
 *     references.json           list of reference instruments
 *     references/<id>/          certificate images
 *     jobs/<jobId>/job.json     one job
 *     jobs/<jobId>/files/       original uploaded data files, never modified
 */

const ID_PATTERN = /^(ref|job|sp|eq|emp)-[0-9a-f]{8}$/;

export function newId(prefix) {
  return `${prefix}-${crypto.randomBytes(4).toString('hex')}`;
}

export function isValidId(id) {
  return typeof id === 'string' && ID_PATTERN.test(id);
}

/** Keep letters, digits, spaces, dot, dash, underscore and brackets; drop anything else. */
function safeFileName(name) {
  const base = path.basename(name ?? 'file').replace(/[^\w .()-]/g, '_').trim();
  return base === '' || base.startsWith('.') ? `file${base}` : base;
}

async function readJson(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return fallback;
    throw err;
  }
}

/** Write to a temporary file then rename, so a crash never leaves half a file. */
async function writeJson(file, data) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  await fs.rename(tmp, file);
}

/** Save bytes exactly as received, under a unique name. Returns the stored name and SHA-256. */
async function saveOriginal(dir, buffer, originalName) {
  await fs.mkdir(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '');
  const storedName = `${stamp}_${crypto.randomBytes(2).toString('hex')}_${safeFileName(originalName)}`;
  await fs.writeFile(path.join(dir, storedName), buffer, { flag: 'wx' });
  return {
    storedName,
    originalName: originalName ?? storedName,
    sha256: crypto.createHash('sha256').update(buffer).digest('hex'),
    sizeBytes: buffer.length,
    uploadedAt: new Date().toISOString(),
  };
}

export function createStore(dataDir) {
  const referencesFile = path.join(dataDir, 'references.json');
  const equipmentFile = path.join(dataDir, 'equipment.json');
  const referenceDir = (id) => path.join(dataDir, 'references', id);
  const employeesFile = path.join(dataDir, 'employees.json');
  const employeeDir = (id) => path.join(dataDir, 'employees', id);
  const jobDir = (id) => path.join(dataDir, 'jobs', id);
  const jobFile = (id) => path.join(jobDir(id), 'job.json');
  const jobFilesDir = (id) => path.join(jobDir(id), 'files');

  return {
    dataDir,

    // Customer equipment register
    async listEquipment() {
      return readJson(equipmentFile, []);
    },
    async hasEquipmentFile() {
      return (await readJson(equipmentFile, null)) !== null;
    },
    async getEquipment(id) {
      return (await this.listEquipment()).find((e) => e.id === id) ?? null;
    },
    async saveEquipment(item) {
      const all = await this.listEquipment();
      const index = all.findIndex((e) => e.id === item.id);
      if (index === -1) all.push(item);
      else all[index] = item;
      await writeJson(equipmentFile, all);
      return item;
    },

    // Reference instruments
    async listReferences() {
      return readJson(referencesFile, []);
    },
    async getReference(id) {
      return (await this.listReferences()).find((r) => r.id === id) ?? null;
    },
    async saveReference(reference) {
      const all = await this.listReferences();
      const index = all.findIndex((r) => r.id === reference.id);
      if (index === -1) all.push(reference);
      else all[index] = reference;
      await writeJson(referencesFile, all);
      return reference;
    },
    async saveReferenceImage(id, buffer, originalName) {
      return saveOriginal(referenceDir(id), buffer, originalName);
    },
    referenceImagePath(id, storedName) {
      return path.join(referenceDir(id), path.basename(storedName));
    },

    // Employees (calibration engineers, approving officers) and their signature images
    async listEmployees() {
      return readJson(employeesFile, []);
    },
    async getEmployee(id) {
      return (await this.listEmployees()).find((e) => e.id === id) ?? null;
    },
    async saveEmployee(employee) {
      const all = await this.listEmployees();
      const index = all.findIndex((e) => e.id === employee.id);
      if (index === -1) all.push(employee);
      else all[index] = employee;
      await writeJson(employeesFile, all);
      return employee;
    },
    async saveEmployeeSignature(id, buffer, originalName) {
      return saveOriginal(employeeDir(id), buffer, originalName);
    },
    employeeSignaturePath(id, storedName) {
      return path.join(employeeDir(id), path.basename(storedName));
    },

    // Jobs
    async listJobs() {
      let ids;
      try {
        ids = await fs.readdir(path.join(dataDir, 'jobs'));
      } catch (err) {
        if (err.code === 'ENOENT') return [];
        throw err;
      }
      const jobs = await Promise.all(ids.filter(isValidId).map((id) => this.getJob(id)));
      return jobs.filter(Boolean).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    async getJob(id) {
      if (!isValidId(id)) return null;
      return readJson(jobFile(id), null);
    },
    async saveJob(job) {
      await writeJson(jobFile(job.id), job);
      return job;
    },
    async saveJobFile(jobId, buffer, originalName) {
      return saveOriginal(jobFilesDir(jobId), buffer, originalName);
    },
    async readJobFile(jobId, storedName) {
      return fs.readFile(path.join(jobFilesDir(jobId), path.basename(storedName)));
    },
  };
}
