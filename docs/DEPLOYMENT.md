# Deployment

1. Copy `.env.example` to `.env`.
2. Generate a unique operator key and put it in `.env` as `LOCAL_ADMIN_KEY`
   (at least 16 characters). The server refuses to start without it:
   ```bash
   node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"
   ```
3. Set `PUBLIC_BASE_URL` to the address guests actually reach the booth on
   (LAN IP, domain, or the tunnel hostname). Every share link and QR code is
   built from it, so a wrong value sends guests nowhere. Do not leave it on
   `localhost`.
4. Run `npm install`, `npm run build`, then `npm start`.
5. Back up `DATA_DIR`, especially `data/photo-booth.db` and `data/sessions/`.
   Restoring that folder on another machine works because asset paths are
   relative.

`npm run build` compiles `packages/shared` first, then the server, then the web
app. `npm start` serves `apps/web/dist` when it exists.

## Camera access from other devices

Browsers only expose `getUserMedia` over `localhost` or HTTPS. Either terminate
TLS in the app by setting **both** `TLS_CERT_PATH` and `TLS_KEY_PATH` (and make
`PUBLIC_BASE_URL` use `https://`), or put a reverse proxy in front of the booth
and keep those two variables empty. Setting only one of them is a startup error
rather than a silent fallback.

## Development on the LAN

`npm run dev` starts Vite with an `allowedHosts` allowlist. Vite matches exact
hostnames or `.suffix` patterns and has no CIDR support, so a fixed booth address
must be listed:

```bash
BOOTH_ALLOWED_HOSTS=192.168.1.20,booth.local npm run dev
```

The server stores all data locally and does not require an external storage service.

## Automatic Cloudflare quick tunnel

With `cloudflared` installed, one command publishes the production build
without opening router ports and without editing `.env`:

```bash
npm run tunnel
```

`scripts/cloudflare-tunnel.mjs` starts `cloudflared tunnel --url
http://127.0.0.1:3000`, captures the assigned
`https://*.trycloudflare.com` URL, then starts the server with that URL
injected as `PUBLIC_BASE_URL` (plus `TRUST_PROXY=1` and app TLS cleared,
since TLS terminates at the Cloudflare edge). It also verifies the public
URL answers before printing the booth banner, retries tunnel provisioning
a few times (quick tunnels are rate-limited with HTTP 429), repairs a
stale `@photo-booth/shared` workspace link left by a moved repo folder,
and stops the server and tunnel together on Ctrl+C.

Caveats: the hostname changes on every restart, so share links and QR
codes from earlier runs die with the tunnel - keep one run alive for the
whole event and only hand out QR codes after it is up. Quick tunnels have
no uptime guarantee; for a permanent address, route a real domain through
a named tunnel (see the README) and start the same launcher with
`npm run tunnel:named`, which only runs the server and expects that named
tunnel — e.g. the `cloudflared` Windows service — to forward to the
origin port already.
