-- Lifetime counters that outlive the retention policy.
--
-- The dashboard used to derive "all time" totals by counting live rows, so every
-- time cleanup purged an expired session the number went *down*. An operator
-- reads that as lost business, so the totals now live here and only ratchet up.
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

-- Seed from whatever the booth has already recorded so an upgraded install
-- shows the right numbers immediately, without waiting for the first poll.
INSERT OR IGNORE INTO stats_counters
  (id, sessions, completed, failed, originals, finals, downloads, updated_at)
SELECT 1,
  (SELECT COUNT(*) FROM sessions),
  (SELECT COUNT(*) FROM sessions WHERE status = 'completed'),
  (SELECT COUNT(*) FROM sessions WHERE status = 'failed'),
  (SELECT COUNT(*) FROM files WHERE type = 'original'),
  (SELECT COUNT(*) FROM files WHERE type = 'final'),
  (SELECT COUNT(*) FROM downloads),
  COALESCE((SELECT MAX(updated_at) FROM sessions), '1970-01-01T00:00:00.000Z');
