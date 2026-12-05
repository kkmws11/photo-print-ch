PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  start_date TEXT,
  end_date TEXT,
  settings_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  public_token TEXT NOT NULL UNIQUE,
  session_token TEXT UNIQUE,
  share_revoked_at TEXT,
  event_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('created','capturing','processing','completed','failed')),
  layout_id TEXT NOT NULL,
  layout_json TEXT NOT NULL,
  photo_count INTEGER NOT NULL CHECK (photo_count BETWEEN 1 AND 8),
  countdown INTEGER NOT NULL,
  background_color TEXT NOT NULL,
  lighting_color TEXT NOT NULL,
  mirror INTEGER NOT NULL DEFAULT 1,
  frame_id TEXT,
  edit_json TEXT NOT NULL DEFAULT '{}',
  remote_sync_status TEXT NOT NULL DEFAULT 'local_only',
  final_file_id TEXT,
  failure_reason TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT,
  FOREIGN KEY (event_id) REFERENCES events(id)
);

CREATE TABLE IF NOT EXISTS files (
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

CREATE TABLE IF NOT EXISTS upload_tokens (
  token_hash TEXT PRIMARY KEY,
  file_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  FOREIGN KEY (file_id) REFERENCES files(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS downloads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  file_id TEXT,
  kind TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE,
  FOREIGN KEY (file_id) REFERENCES files(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS booth_status (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  camera_status TEXT NOT NULL DEFAULT 'unknown',
  booth_status TEXT NOT NULL DEFAULT 'offline',
  last_heartbeat_at TEXT,
  updated_at TEXT NOT NULL
);

-- Lifetime counters. These only ever increase, so purging expired photos under
-- the retention policy can never make the dashboard's "all time" totals shrink.
CREATE TABLE IF NOT EXISTS stats_counters (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  sessions INTEGER NOT NULL DEFAULT 0,
  completed INTEGER NOT NULL DEFAULT 0,
  failed INTEGER NOT NULL DEFAULT 0,
  originals INTEGER NOT NULL DEFAULT 0,
  finals INTEGER NOT NULL DEFAULT 0,
  downloads INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
INSERT OR IGNORE INTO stats_counters (id, sessions, completed, failed, originals, finals, downloads, updated_at)
SELECT 1, 0, 0, 0, 0, 0, 0, '1970-01-01T00:00:00.000Z';

-- Operator-triggered statistics reset. Counters restart from reset_at; the rows
-- themselves (sessions, files, downloads) are never removed by a reset.
CREATE TABLE IF NOT EXISTS stats_baseline (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  reset_at TEXT NOT NULL
);
INSERT OR IGNORE INTO stats_baseline (id, reset_at) VALUES (1, '1970-01-01T00:00:00.000Z');

CREATE TABLE IF NOT EXISTS print_jobs (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  file_id TEXT REFERENCES files(id) ON DELETE SET NULL,
  queue_number INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('pending_scan', 'queued', 'printing', 'completed', 'cancelled')),
  notes TEXT,
  created_at TEXT NOT NULL,
  scanned_at TEXT,
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS frame_defs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  cells TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_created_at ON sessions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_status ON sessions(status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_sessions_session_token
  ON sessions(session_token)
  WHERE session_token IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_files_session_type ON files(session_id, type, file_index);
CREATE INDEX IF NOT EXISTS idx_downloads_session ON downloads(session_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_print_jobs_session ON print_jobs(session_id);
CREATE INDEX IF NOT EXISTS idx_print_jobs_status ON print_jobs(status, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_print_jobs_queue ON print_jobs(queue_number, created_at ASC);

-- Latest schema version. Existing databases are upgraded by database/migrations/*.sql.
PRAGMA user_version = 10;
