-- ===== 005: service reports (user request, 28 Dec 2026) =====
-- One service report per job: written by the app from the job, then edited on the page by the
-- engineer (header table, Service Details / Comments with text, photos and tables, Job complete,
-- engineer's signature). The whole report is kept as JSON in "data"; photos are kept byte for byte.
-- Only adds tables: the version already live keeps working.
CREATE TABLE IF NOT EXISTS osc_service_reports (
  job_id      TEXT PRIMARY KEY REFERENCES osc_jobs(id),
  data        JSONB NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS osc_service_report_images (
  id            TEXT PRIMARY KEY,
  job_id        TEXT NOT NULL REFERENCES osc_jobs(id),
  original_name TEXT NOT NULL,
  content_type  TEXT NOT NULL,
  sha256        TEXT NOT NULL,
  size_bytes    INTEGER NOT NULL,
  content       BYTEA NOT NULL,
  uploaded_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS osc_service_report_images_job ON osc_service_report_images (job_id);
