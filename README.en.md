# Photo Booth

[ไทย](README.md) · **English**

A web photo booth for events. Guests take and compose photos at the booth, then open a link or QR code on their phone to view and download their pictures. Staff manage print requests from a central queue.

The app runs on the organizer's machine, stores data in SQLite, and keeps photos in a local data folder.

## Key features

- Take photos through the camera, pick a layout, set a countdown, and retake shots
- Adjust the background and compose the shot before saving
- Generate a share page for guests via link or QR code, with download of all photos as a ZIP
- Supports GIF and video files from the booth
- A print-request queue for staff, plus an admin-protected settings page
- Optional print requests and email delivery of share links

## Requirements

- Node.js 22 or later
- npm 9 or later

## Local quick start

Install dependencies and create the config file from the example:

```bash
npm install
cp .env.example .env
```

On Windows PowerShell, use this instead of `cp`:

```powershell
Copy-Item .env.example .env
```

Open `.env` and set `LOCAL_ADMIN_KEY` to a long, unique random value of at least 16 characters, then start the server and web app:

```bash
npm run dev
```

Open `http://localhost:3000` from the machine running the app. In development, Vite serves the web app on port 3000 and proxies API calls to the server on port 3001.

## Booth and sharing configuration

Edit `.env` before letting guests use the booth:

| Variable | Purpose |
| --- | --- |
| `LOCAL_ADMIN_KEY` | Key for Settings and staff tools. Must be set before the server starts |
| `PUBLIC_BASE_URL` | The address guests actually reach. Used to build share links and QR codes, e.g. `http://192.168.1.20:3000` |
| `DATA_DIR` | Where the database and photos live. Defaults to `./data` |
| `HOST`, `PORT` | Server bind address and port. Defaults to `0.0.0.0:3000` |
| `TRUST_PROXY` | Set to `1` only when the app sits behind a trusted reverse proxy |
| `TLS_CERT_PATH`, `TLS_KEY_PATH` | Certificate and private key for built-in HTTPS. Set both or neither |
| `RESEND_API_KEY`, `EMAIL_FROM` | Optional, for sending share links by email via Resend |

Event defaults such as the event name, layouts, backgrounds, and retention period live in `config.json`, with further runtime settings on the `/settings` page.

Camera access from other devices requires HTTPS; browsers allow the camera on `localhost` without it. For LAN development, set `BOOTH_ALLOWED_HOSTS` as described in the [Deployment guide](docs/DEPLOYMENT.md).

## Publishing to the internet with Cloudflare Tunnel

Use Cloudflare Tunnel when guests need to reach the booth or shared photo pages from a mobile network without opening inbound ports on your router.

### Fastest path: automatic Quick Tunnel (`*.trycloudflare.com`)

If you have no domain of your own, one command does it all. First install [`cloudflared`](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) on the booth machine, then run:

```bash
npm run tunnel
```

The `scripts/cloudflare-tunnel.mjs` launcher handles everything: it checks `cloudflared`, that the port is free, and the build; opens a Quick Tunnel to `http://127.0.0.1:3000`; reads the `https://….trycloudflare.com` URL Cloudflare assigns; then starts the server with that URL as `PUBLIC_BASE_URL` automatically (no `.env` editing needed). It verifies the public URL really responds, prints the booth link, and a single `Ctrl+C` stops both the app and the tunnel. If Cloudflare answers `429` while handing out a tunnel (Quick Tunnels are rate-limited), the launcher retries up to 3 times, 10 seconds apart, and it waits a few seconds for the public URL to become reachable because `trycloudflare.com` DNS can take a moment.

Quick Tunnel caveats:

- The URL **changes on every restart**, and links/QR codes from a previous run stop working. Keep the tunnel up for the whole event and only hand out QR codes after it is running.
- Anyone with the link can open the guest pages. `/staff` and `/settings` stay protected by `LOCAL_ADMIN_KEY` as usual.
- Cloudflare gives no uptime guarantee for Quick Tunnels. They suit testing and one-off events; for an address that stays the same every day, use a Named Tunnel with your own domain (next section).
- Extra options are listed below (`npm run tunnel -- --open` passes `--open` through to the launcher).

Launcher options (`npm run tunnel`):

| Option | Purpose |
| --- | --- |
| `--open` | Open the public URL in a browser as soon as it is ready |
| `--build` / `--no-build` | Force a rebuild first / never build (a build must already exist) |
| `--port 3000` | Origin port the tunnel forwards to (defaults to `PORT` from `.env`) |
| `--timeout 60` | Max seconds to wait for a URL from Cloudflare (default 60) |
| `--no-install` | Do not run `npm install` to repair workspace links (when you want full manual control) |
| `--mode named` | Do not open a tunnel yourself; start only the server, for use with a tunnel that already runs separately, e.g. a Windows Service |

### Named Tunnel (stable domain)

Use a domain managed through Cloudflare and install `cloudflared` on the same machine as the app, following the [Cloudflare Tunnel getting started guide](https://developers.cloudflare.com/tunnel/get-started/).

1. Configure `.env` with the public URL using the hostname you will bind to the tunnel:

   ```dotenv
   PUBLIC_BASE_URL=https://booth.example.com
   TRUST_PROXY=1
   ```

   Replace `booth.example.com` with your domain, and set `TRUST_PROXY=1` when the app sits behind Cloudflare Tunnel, a reverse proxy you control.

2. Create the tunnel in the Cloudflare Dashboard under **Networking > Tunnels**, then add a **Published application route** with the hostname `booth.example.com` and service URL `http://localhost:3000` (or the port from `PORT`). See [publish an app via Tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/get-started/).

3. Run the app in production on the booth machine:

   ```bash
   npm run build
   npm start
   ```

   Then keep `cloudflared` connected to the tunnel. Guests reach the booth at `https://booth.example.com`; no app-level `TLS_CERT_PATH`/`TLS_KEY_PATH` is needed when HTTPS terminates at Cloudflare. As a shortcut for the `npm run build` + `npm start` pair you can run `npm run tunnel:named` instead (it builds if needed and sets `TRUST_PROXY=1`), but the external tunnel itself still has to run separately.

4. Open the public URL from a phone, take a photo, and scan the QR code to check. Make sure `PUBLIC_BASE_URL` matches this hostname so share links and QR codes point back to the correct public address.

A tunnel makes the hostname reachable from the internet, so use a hard-to-guess `LOCAL_ADMIN_KEY` and never share it with guests. If you restrict staff pages with Cloudflare Access, write the policy so guests can still reach `/booth` and `/p/:token`.

## Pages

- `/` — landing page and booth entry point
- `/booth` — photo capture and composition flow
- `/p/:token` — guest photo view/download page
- `/staff` — print-request queue and staff tools
- `/settings` — booth and system settings, requires `LOCAL_ADMIN_KEY`

## Common commands

```bash
npm run dev          # server + web for development
npm run build        # shared package, server, and web
npm start            # run from the build
npm run tunnel       # app + automatic Quick Tunnel, get a *.trycloudflare.com link
npm run tunnel:named # app only, for use with an already-running Named Tunnel
npm test             # server and web tests
npm run typecheck    # TypeScript check
```

## Data and backups

All data lives under `DATA_DIR` (normally `data/`): the `photo-booth.db` SQLite database and the photos in `sessions/`. Back up the whole folder regularly, and make sure the app can write to it.

On startup the database schema is updated via migrations. To move data from an older version, see `npm run storage:migrate` and the cautions in the [Troubleshooting guide](docs/TROUBLESHOOTING.md).

## Project structure

- `apps/web` — React + Vite web app
- `apps/server` — Express API, SQLite, file storage, ZIP creation
- `packages/shared` — shared types and configuration
- `database` — schema and migrations
- `assets` — layout catalog and assets
- `docs` — API, architecture, deployment, and troubleshooting documentation

Further reading: [Architecture](docs/ARCHITECTURE.md) · [API](docs/API.md) · [Deployment](docs/DEPLOYMENT.md) · [Troubleshooting](docs/TROUBLESHOOTING.md) · [Attribution](docs/ATTRIBUTION.md)
