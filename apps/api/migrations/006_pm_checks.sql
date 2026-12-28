-- ===== 006: PM checklists (user request, 28 Dec 2026) =====
-- One PM (preventive maintenance) checklist per job, done before calibration: the answers to each
-- item, the temperature / humidity check, remarks and the engineer's signature, kept as JSON in "data".
-- Only adds a table: the version already live keeps working.
CREATE TABLE IF NOT EXISTS osc_pm_checks (
  job_id      TEXT PRIMARY KEY REFERENCES osc_jobs(id),
  data        JSONB NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
