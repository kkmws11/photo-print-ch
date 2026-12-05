# API

The server exposes the API and the built web app on a single port. All paths are
prefixed with `/api`.

## Guest (no credentials, rate limited)

| Method | Path | Notes |
|---|---|---|
| `GET` | `/api/config` | The booth's guest-facing settings: event name/id, camera resolution + mirror + default device, countdown choices, `defaultLayout`, `defaultBackground`, feature flags and `retentionHours`. Deliberately public so the kiosk can boot without an operator key; it contains no secrets. |
| `POST` | `/api/session` | Create a session. Body: `layoutId`, `layout`, `photoCount`, `countdown`, `backgroundColor`, `lightingColor`, `mirror`. |
| `GET` | `/api/session/:id` | Session metadata. |
| `PATCH` | `/api/session/:id` | Patch status, layout, countdown, colours, mirror or `editJson`. |
| `POST` | `/api/session/:id/files/:type/:index` | Store one image. `type` is `original`, `final`, `preview`, `gif` or `video`; `index` is 0-7. `gif` must be `GIF87a`/`GIF89a`, `video` must be `video/webm` or `video/mp4` (the booth uploads either at index 0); they are accepted even for completed sessions — they are encoded in the background and never feed the print pipeline. |
| `DELETE` | `/api/session/:id/files/:fileId` | Delete one original (used by "retake all"). |
| `GET` | `/api/session/:id/file/:fileId` | Stream a session file. |
| `POST` | `/api/session/:id/complete` | Finish the session; requires all planned originals plus a final. |
| `DELETE` | `/api/session/:id/share` | Revoke the public share link. |
| `POST` | `/api/booth/heartbeat` | Booth/camera status. **Requires an `Origin` header**; a request without one is rejected with `403 ORIGIN_REQUIRED`. |

### Session authentication

Session routes require the `x-session-token` header. The token is **not** accepted
from the query string: it used to be readable as `?token=`, which leaked a
full-access credential into access logs, browser history and `Referer` headers.
The web client therefore fetches photos with the header and renders them as blob
URLs (`sessionFileBlobUrl` in `apps/web/src/api.ts`).

## Public share

| Method | Path | Notes |
|---|---|---|
| `GET` | `/api/public/:token` | Session metadata without tokens. `404 SHARE_NOT_FOUND` once revoked or deleted. |
| `GET` | `/api/public/:token/file/:fileId` | Stream a file. Only requests with `?download=1` (the explicit save button) are counted in the `downloads` statistic — plain `<img>` views from the share page are not. |
| `GET` | `/api/public/:token/download-all` | ZIP of every stored file. |
| `GET` | `/api/download/:token` | Redirect to `/p/:token`. |
| `POST` | `/api/public/:token/print-request` | Ask staff to print the final photo (creates a `pending_scan` print job). |
| `GET` | `/api/public/:token/print-status` | Print status for the share page. |
| `GET` | `/api/public/:token/print-status/stream` | Server-sent events stream of print status. |
| `POST` | `/api/public/:token/email` | Email the share link via Resend. Body `{ "email": "guest@example.com" }` is optional — when omitted the configured operator recipient is used. Returns `403 EMAIL_DISABLED` while the switch is off, `503 EMAIL_NOT_CONFIGURED` without `RESEND_API_KEY`, and `429 RATE_LIMITED` after 5 requests/minute. |

## Operator (requires the key)

Send `x-local-admin-key: v1.<LOCAL_ADMIN_KEY>` (or `Authorization: Bearer v1.<key>`).
An empty `x-local-admin-key` header falls back to the Bearer token. Ten failed
attempts from one address earn a temporary `429 TOO_MANY_ATTEMPTS`.

| Method | Path | Notes |
|---|---|---|
| `GET` | `/api/stats` | Counts since the last reset, plus lifetime totals. Lifetime figures come from a monotonic counter table so the retention policy can never make them shrink. |
| `POST` | `/api/stats/reset` | Move the statistics baseline. Never deletes photos. |
| `GET` | `/api/sessions?limit=N` | Recent sessions. |
| `GET` | `/api/settings` | Full settings. Public `/api/config` omits `emailTo` / `emailFrom` and exposes only `emailRecipientConfigured`. |
| `POST` | `/api/email/test` | Send a test email to the configured recipient (or to the address in `{ "email": "…" }`). |
| `PUT` | `/api/settings` | Replace settings. `event.id` must match `^[A-Za-z0-9_-]{1,80}$`; `countdown` holds 1-8 values of 7-30 seconds. `branding` accepts up to 3 logos as `logoUrls` (each an inline `data:image/(png|webp|jpeg);base64,…` URL, max ~180 KB each); a legacy single `branding.logoUrl` is normalised to `logoUrls` on read and on save. |
| `GET` | `/api/storage` | Bytes used under `DATA_DIR/sessions` (cached for 30s). |
| `GET` | `/api/operator/health` | Health payload (the only liveness probe; requires the key). |
| `GET` | `/api/staff/print-queue` | Print queue for the staff page. |
| `POST` | `/api/staff/toggle-print` | Enable/disable printing from the booth. |
| `POST` | `/api/staff/print-queue/:id/scan` | Scan a job's QR to confirm it (`pending_scan` → `queued`). |
| `POST` | `/api/staff/print-queue/:id/status` | Update a job's status. |
| `POST` | `/api/staff/print-queue/:id/complete` | Mark a job completed. |
| `DELETE` | `/api/staff/print-queue/:id` | Remove a job from the queue. |

## Share links

`publicUrl` is always built from `PUBLIC_BASE_URL` and never from the `Host`
header, so a forged header cannot redirect a guest's QR code.

## Errors

`{ "error": { "code", "message", "requestId" } }` with codes such as
`INVALID_ID`, `ORIGINALS_INCOMPLETE`, `SESSION_LOCKED`, `FILE_NOT_PRESENT`,
`RATE_LIMITED` and `LOCAL_ADMIN_REQUIRED`.

All persistent photo data stays on the booth machine.
