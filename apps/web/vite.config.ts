import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  publicDir: '../../assets',
  server: {
    port: 3000,
    strictPort: true,
    // The booth is opened from other machines on the venue network (and from a
    // phone, for the QR page), so an allowlist containing a single hostname made
    // the browser refuse every LAN address with "Blocked request".
    //
    // Vite matches these as exact hostnames or as `.suffix` patterns - it has no
    // CIDR support - so a fixed booth address has to be listed. `devgt.surls.tech`
    // is the booth's public tunnel; any other host goes through BOOTH_ALLOWED_HOSTS
    // (comma separated) instead of editing this file:
    //   BOOTH_ALLOWED_HOSTS=192.168.1.20,booth.local
    //
    // `true` (allow everything) is deliberately not used: the dev server has no
    // other protection against DNS rebinding.
    allowedHosts: [
      'localhost',
      '.local',
      // The booth's public tunnel: the dev server is opened from this hostname
      // on this machine as well. (Additional hosts come from BOOTH_ALLOWED_HOSTS.)
      'devgt.surls.tech',
      ...(process.env.BOOTH_ALLOWED_HOSTS ?? '')
        .split(',')
        .map(host => host.trim())
        .filter(Boolean)
    ],
    proxy: {
      // changeOrigin:true rewrites the Host header to 127.0.0.1:3001, so the API
      // would build share/public URLs pointing at 127.0.0.1 instead of the host
      // the guest actually opened. Keep the original Host so URLs follow the
      // address used to reach the booth (LAN IP, domain, ...).
      '/api': { target: 'http://127.0.0.1:3001', changeOrigin: false },
      // Two-screen preview relay (controller iPad -> server -> display TV).
      '/ws': { target: 'ws://127.0.0.1:3001', ws: true, changeOrigin: false }
    }
  },
  build: { outDir: 'dist', sourcemap: true }
});
