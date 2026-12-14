-- ===== 003: login sessions table =====
-- The lab system creates this in its 001_users migration; same definition, in case the branch lacks it.
-- Sessions are shared with the lab system's table on the branch (each app uses its own cookie).
CREATE TABLE IF NOT EXISTS session (
  sid    VARCHAR PRIMARY KEY,
  sess   JSON NOT NULL,
  expire TIMESTAMP(6) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_session_expire ON session(expire);
