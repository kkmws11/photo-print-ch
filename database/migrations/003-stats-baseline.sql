-- Operator-triggered statistics reset.
--
-- Resetting counters must never delete a guest's photos, so the dashboard keeps a
-- baseline timestamp and reports everything created after it. All-time totals
-- stay available alongside for reference.
CREATE TABLE IF NOT EXISTS stats_baseline (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  reset_at TEXT NOT NULL
);

INSERT OR IGNORE INTO stats_baseline (id, reset_at) VALUES (1, '1970-01-01T00:00:00.000Z');
