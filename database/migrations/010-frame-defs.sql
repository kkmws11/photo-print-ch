-- Admin-authored overlay frames. The artwork (a transparent-PNG strip whose
-- windows were chroma-keyed out in the admin's browser) lives on disk under
-- data/frames/<id>.png; this row carries the normalized photo-cell geometry so
-- the booth can render straight into the frame's windows instead of the base
-- layout. Existing booths gain the table on boot by this migration.
CREATE TABLE IF NOT EXISTS frame_defs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  cells TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

PRAGMA user_version = 10;
