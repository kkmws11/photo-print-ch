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

CREATE INDEX IF NOT EXISTS idx_print_jobs_session ON print_jobs(session_id);
CREATE INDEX IF NOT EXISTS idx_print_jobs_status ON print_jobs(status, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_print_jobs_queue ON print_jobs(queue_number, created_at ASC);
