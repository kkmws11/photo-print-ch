# Structure

- `apps/server` — Express API, SQLite, local file storage and ZIP downloads
- `apps/web` — booth, editor, result and public share screens
- `packages/shared` — shared types and configuration contracts (compiled to
  `packages/shared/dist`; build it with `npm run build:shared`)
- `database` — schema and migrations
- `assets` — `catalog.json`, the booth's single layout
- `sticker-artwork` — the archived sticker collection: artwork, its own
  catalogue and the generators that maintain it. Nothing here is served or built
- `scripts` — `smoke-test.mjs`, `fetch-fonts.mjs` (regenerates the self-hosted
  fonts) and the sticker generators/emoji fetcher
- `docs` — API, architecture, deployment, structure and troubleshooting notes,
  plus `ATTRIBUTION.md` for the third-party sticker artwork
