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
