-- Preserve old sessions: the previous public token also becomes the initial access token.
UPDATE sessions SET session_token = public_token WHERE session_token IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_sessions_session_token
  ON sessions(session_token)
  WHERE session_token IS NOT NULL;
