-- Asset locations are stored relative to DATA_DIR/sessions from now on, so the
-- booth can be copied to another machine (or another disk) without invalidating
-- every photo it has ever taken.
--
-- Rows written by earlier builds hold an absolute path from whichever machine
-- created them - for example /home/kai/project/photo/data/sessions/... - and go
-- stale the moment the project moves. They are rewritten to the canonical
-- layout that the booth has always used on disk, which the storage resolver
-- rebuilds from the row's own event id, session id, type and filename.
UPDATE files
SET local_path =
      'events/' || (SELECT s.event_id FROM sessions s WHERE s.id = files.session_id) ||
      '/sessions/' || files.session_id ||
      CASE files.type
        WHEN 'original' THEN '/original/'
        WHEN 'final'    THEN '/final/'
        WHEN 'preview'  THEN '/preview/'
        ELSE '/'
      END ||
      files.filename
WHERE local_path IS NOT NULL
  AND local_path IS NOT ''
  AND (local_path LIKE '/%' OR local_path GLOB '[A-Za-z]:*');
