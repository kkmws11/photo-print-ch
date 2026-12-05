# Architecture

- Express serves the web app and local API from one port; the same process
  optionally terminates TLS (both branches share a single `listen()` path).
- SQLite stores sessions and metadata. Migrations live in `database/migrations`
  and are applied at boot after an automatic backup.
- Images are validated by magic bytes and size, streamed to
  `DATA_DIR/tmp/<uuid>.part`, then atomically renamed into
  `DATA_DIR/sessions/events/<event>/sessions/<session>/<type>/`.
- `files.local_path` is stored **relative** to `DATA_DIR/sessions`. An absolute
  path would pin the booth to one machine: move the folder or change `DATA_DIR`
  and every photo would 404 even though the bytes were still on disk. The
  storage resolver also tolerates legacy absolute rows from an older install.
- Public QR links stream files from the local filesystem, and the share URL is
  always built from `PUBLIC_BASE_URL` — never from the `Host` header.
- Session tokens travel in the `x-session-token` header only; the web client
  renders photos as blob URLs so no credential ever reaches a URL.
- Cleanup removes abandoned sessions **and** completed sessions past the
  retention window, and sweeps `.part` files older than an hour. Lifetime
  statistics live in `stats_counters` and only ratchet upwards, so purging old
  photos can never make the dashboard's "all time" totals go down.

## Backgrounds and decoration

A photo is a **background** plus the captured shots. There is no frame layer,
the renderer has no per-style artwork at all, and the guest cannot place
anything on the photo: no stickers, no text, no manual zoom. The booth's only
choice is the frame, and that is what keeps the shoot fast.

- `apps/web/src/editor/backgrounds.ts` owns the shape list (`PATTERN_SHAPES`:
  `polka`, `grid`, `stars`, `hearts`, `gingham`, `stripes-v`, `stripes-h`,
  `rainbow-v`, `pastel-h`) and the colour palettes. Every shape is
  **procedural**, so a pattern is crisp at any print size and the catalogue
  carries only the booth's layout. Adding another shape is a deliberate
  product decision, not a drop-in: a shape is only useful if the guest can
  also recolour it.
- A background round-trips through the session's `backgroundColor` as one string:
  `pattern:<shape>:<ink>:<paper>:<size>`, or a plain `#rrggbb`. Every part is
  validated by `decodePattern` before it is painted, so a truncated or
  hand-edited value cannot half-apply.
- `drawBackground()` paints that string. The unit is `pattern.size * scale`, so
  a small preview shows the same pattern at the same relative size as the
  exported photo.
- Anything that is not a decodable pattern is painted a known hex fallback
  rather than being passed to `ctx.fillStyle`. This matters: the browser
  *silently ignores* an invalid colour, so a bad value would otherwise leave
  whatever colour was set previously still showing. A stored background can
  outlive the pattern that drew it.
