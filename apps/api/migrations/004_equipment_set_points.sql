-- ===== 004: set points stored on each piece of equipment =====
-- Water baths: each bath's set points come from MSD's equipment table (user decision, 16 Dec 2026),
-- e.g. WBC67 30/50/70 °C ± 1, CRE26 25 °C ± 1. A new job for the unit starts with these.
-- Empty for equipment whose set points come from its calibration setup (ovens).
ALTER TABLE osc_equipment ADD COLUMN IF NOT EXISTS set_points JSONB NOT NULL DEFAULT '[]';
