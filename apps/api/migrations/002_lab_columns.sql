-- ===== 002: lab columns this app relies on =====
-- The lab system adds these in its own migrations (002_signatures, 035_known_as). A branch made
-- before those ran doesn't have them yet. Same definitions as the lab system's, so running the
-- lab's migrations later changes nothing. Safe to run more than once.
ALTER TABLE employees ADD COLUMN IF NOT EXISTS signature_image      TEXT;
ALTER TABLE employees ADD COLUMN IF NOT EXISTS signature_updated_at TIMESTAMPTZ;
ALTER TABLE employees ADD COLUMN IF NOT EXISTS known_as             TEXT NOT NULL DEFAULT '';
