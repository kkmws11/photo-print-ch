-- Print jobs are opt-in. Existing booths that inherited the old implicit default
-- must be turned back off so an operator consciously enables printing.
INSERT INTO settings (key, value_json, updated_at)
VALUES ('printEnabled', 'false', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
ON CONFLICT(key) DO UPDATE SET
  value_json = 'false',
  updated_at = excluded.updated_at;
