-- Existing installations need an access token independent from the public share token.
ALTER TABLE sessions ADD COLUMN session_token TEXT;
ALTER TABLE sessions ADD COLUMN share_revoked_at TEXT;
