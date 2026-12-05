-- Short video capture: the booth records a ~15s clip of the shoot so guests
-- get a moving strip instead of (or in addition to) the animated GIF. The
-- files.type CHECK constraint predates the format, so the table is rebuilt
-- with 'video' added. Migration 008 already widened it to include 'gif';
-- foreign keys are disabled by the migration runner around this file, so
-- children keep referencing the table by name.
CREATE TABLE files_new (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('original','final','preview','session','gif','video')),
  file_index INTEGER NOT NULL DEFAULT 0,
  filename TEXT NOT NULL,
  local_path TEXT,
  remote_path TEXT,
  storage_key TEXT,
  mime_type TEXT NOT NULL,
  size INTEGER NOT NULL DEFAULT 0,
  sha256 TEXT,
  uploaded INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

INSERT INTO files_new (id, session_id, type, file_index, filename, local_path, remote_path, storage_key, mime_type, size, sha256, uploaded, created_at)
SELECT id, session_id, type, file_index, filename, local_path, remote_path, storage_key, mime_type, size, sha256, uploaded, created_at FROM files;

DROP TABLE files;
ALTER TABLE files_new RENAME TO files;

CREATE INDEX IF NOT EXISTS idx_files_session_type ON files(session_id, type, file_index);
