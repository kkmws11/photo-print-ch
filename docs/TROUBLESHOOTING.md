# Troubleshooting

## Camera does not open

Use `localhost` or HTTPS. Browsers usually block camera access on an insecure LAN URL.

## The server exits immediately with no output

Check `TLS_CERT_PATH` and `TLS_KEY_PATH`: they must be set together. An unreadable
certificate now fails with a message naming the file instead of dying quietly.

## `SqliteError: duplicate column name: session_token` on boot

A database left behind by a build that predates the fresh-install fix. It has the
current tables but still reports `user_version = 0`, so the migration runner tries
to add columns that `schema.sql` already created.

Delete `data/photo-booth.db` (plus the `-shm` and `-wal` files) to start clean. Do
this **only** if the booth has no photos you still need - restore a `data/` backup
onto a machine running the current build instead if it does.

## `npm run build` or `npm run typecheck` cannot find `@photo-booth/shared`

`packages/shared` is a real compiled package. Run `npm run build:shared` (the
`build`, `typecheck` and `dev` scripts already do this first) so
`packages/shared/dist` exists.

## Files are not available

Check that the process can write to `DATA_DIR`, especially `data/sessions/` and
`data/tmp/`. Asset locations in the database are relative to `data/sessions/`;
run `npm run storage:migrate` after restoring a backup from an older version.

## Uploads fail with `400 INVALID_ID`

The event id in the settings page contains characters that are not safe in a
folder name (spaces, Thai letters, punctuation). Use letters, numbers, `-` and
`_` only. The settings form now blocks this before saving.

## QR opens the wrong host

`publicUrl` always comes from `PUBLIC_BASE_URL` in `.env`. Set it to the address
guests actually reach the booth on; the Host header is ignored on purpose, so
opening the booth through a different address no longer changes the QR code.

## The booth is stuck in a retake loop

This used to happen when "retake this photo" deleted the original before the
guest confirmed: cancelling left a permanent gap and `complete` answered
`409 ORIGINALS_INCOMPLETE`. A retake now overwrites the same slot, and the editor
sends the guest back to the camera if photos are still missing.

## Photos disappear after a while

That is the retention policy working. Completed sessions are deleted after
`retentionHours`; the share page then says the photos have been removed. Raise
the value on the settings page if guests need longer. Lifetime statistics do not
drop when this happens.

## `429 RATE_LIMITED` or `429 TOO_MANY_ATTEMPTS`

Session starts are limited to 30/minute per address and uploads to 20/10s, which
is generous for a real booth. The operator key is locked for a few minutes after
ten wrong guesses.
