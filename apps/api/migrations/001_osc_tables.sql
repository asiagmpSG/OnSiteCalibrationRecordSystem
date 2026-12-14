-- ===== 001: on-site calibration (osc_) tables, on a branch of the calibration lab database =====
-- Reuses the lab system's employees, customers and reference_standards tables.
-- Adds columns to reference_standards and creates our own osc_ tables.
-- Safe to run more than once. Never drops or changes the lab system's data.

-- Reference instruments: the lab's reference_standards, with the fields our reports need
ALTER TABLE reference_standards ADD COLUMN IF NOT EXISTS serial_no       TEXT NOT NULL DEFAULT '';
ALTER TABLE reference_standards ADD COLUMN IF NOT EXISTS model           TEXT NOT NULL DEFAULT '';
ALTER TABLE reference_standards ADD COLUMN IF NOT EXISTS calibration_lab TEXT NOT NULL DEFAULT '';

-- How our app reads each reference instrument's files and names it in the method text
CREATE TABLE IF NOT EXISTS osc_reference_settings (
  reference_id  INTEGER PRIMARY KEY REFERENCES reference_standards(id),
  import_format TEXT NOT NULL DEFAULT '',       -- accumac-txt, testo440-csv ...
  channel       TEXT NOT NULL DEFAULT '',       -- testo: column with the temperature
  date_format   TEXT NOT NULL DEFAULT 'MM-DD-YY',
  method_label  TEXT NOT NULL DEFAULT '',       -- "Reference RTD", "thermocouple sensor"
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Reference calibration certificate pages (images), attached to the report.
-- A removed page stays in the table (removed = true), so nothing is ever lost.
CREATE TABLE IF NOT EXISTS osc_reference_images (
  id            SERIAL PRIMARY KEY,
  reference_id  INTEGER NOT NULL REFERENCES reference_standards(id),
  stored_name   TEXT NOT NULL,
  original_name TEXT NOT NULL,
  mime          TEXT NOT NULL,
  sha256        TEXT NOT NULL,
  size_bytes    INTEGER NOT NULL,
  content       BYTEA NOT NULL,
  position      INTEGER NOT NULL DEFAULT 0,
  removed       BOOLEAN NOT NULL DEFAULT false,
  uploaded_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (reference_id, stored_name)
);

-- Signature images as they were when used to sign. The lab's employees.signature_image only
-- holds the current one; a signed report must keep showing the image it was signed with.
CREATE TABLE IF NOT EXISTS osc_signature_images (
  sha256      TEXT PRIMARY KEY,
  mime        TEXT NOT NULL,
  content     BYTEA NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Customer equipment register (ovens ...), linked to the lab's customers
CREATE TABLE IF NOT EXISTS osc_equipment (
  id           TEXT PRIMARY KEY,                 -- eq-xxxxxxxx
  customer_id  INTEGER NOT NULL REFERENCES customers(id),
  profile      TEXT NOT NULL,                    -- msd-drying-oven ...
  name         TEXT NOT NULL,                    -- Drying Oven
  tag          TEXT NOT NULL,                    -- DOK55
  manufacturer TEXT NOT NULL DEFAULT '',
  model        TEXT NOT NULL DEFAULT '',
  serial_no    TEXT NOT NULL DEFAULT '',
  location     TEXT NOT NULL DEFAULT '',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Calibration jobs. The whole job (set points, windows, manual readings, signatures) is kept
-- in "data" exactly as the app uses it; the columns repeat the main fields for lists and searches.
CREATE TABLE IF NOT EXISTS osc_jobs (
  id                   TEXT PRIMARY KEY,         -- job-xxxxxxxx
  equipment_id         TEXT REFERENCES osc_equipment(id) ON DELETE SET NULL,
  profile              TEXT NOT NULL DEFAULT '',
  report_no            TEXT NOT NULL DEFAULT '',
  job_no               TEXT NOT NULL DEFAULT '',
  calibration_date     DATE,
  engineer_employee_id INTEGER,                  -- employees.id
  approver_employee_id INTEGER,                  -- employees.id
  data                 JSONB NOT NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS osc_jobs_equipment ON osc_jobs (equipment_id);

-- Original uploaded reading files, byte for byte, never changed
CREATE TABLE IF NOT EXISTS osc_job_files (
  job_id        TEXT NOT NULL REFERENCES osc_jobs(id),
  stored_name   TEXT NOT NULL,
  original_name TEXT NOT NULL,
  sha256        TEXT NOT NULL,
  size_bytes    INTEGER NOT NULL,
  content       BYTEA NOT NULL,
  uploaded_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (job_id, stored_name)
);
