/**
 * End-to-end smoke test against a running booth (default http://127.0.0.1:3999).
 *   node smoke-test.mjs
 */
import { readFileSync } from 'node:fs';

const BASE = process.env.SMOKE_BASE ?? 'http://127.0.0.1:3999';
// Read the operator key and public base URL from .env so the script works
// without extra setup and the share-link assertion matches the server's config.
const envFile = readFileSync(new URL('../.env', import.meta.url), 'utf8').split(/\r?\n/);
const envValue = (name) => envFile.find(line => line.startsWith(`${name}=`))?.split('=')[1]?.trim();
const KEY = process.env.LOCAL_ADMIN_KEY ?? envValue('LOCAL_ADMIN_KEY') ?? '';
const EXPECTED_PUBLIC_BASE = (process.env.PUBLIC_BASE_URL ?? envValue('PUBLIC_BASE_URL') ?? 'http://localhost:3000').replace(/\/$/, '');
const results = [];
const check = (name, pass, detail = '') => {
  results.push({ name, pass });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ` -> ${detail}` : ''}`);
};

const jpeg = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]),
  Buffer.alloc(4096, 0x20)
]);

const call = async (path, init = {}) => {
  const response = await fetch(`${BASE}${path}`, init);
  const type = response.headers.get('content-type') ?? '';
  const body = type.includes('json') ? await response.json().catch(() => null) : await response.arrayBuffer();
  return { status: response.status, body, response };
};
const json = (payload, headers = {}) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json', ...headers },
  body: JSON.stringify(payload)
});

const health = await call('/api/operator/health', { headers: { 'x-local-admin-key': `v1.${KEY}` } });
check('GET /api/operator/health', health.status === 200, `status ${health.status}`);

const layout = {
  id: 'strip-3', name: '3 Shots Strip', photoCount: 3, orientation: 'portrait',
  width: 600, height: 1800, padding: 20, gap: 20, border: 0,
  cells: [
    { x: 0.1, y: 0.1, width: 0.8, height: 0.25 },
    { x: 0.1, y: 0.4, width: 0.8, height: 0.25 },
    { x: 0.1, y: 0.7, width: 0.8, height: 0.25 }
  ]
};
// The server enforces a 7-second minimum countdown.
const created = await call('/api/session', json({
  layoutId: layout.id, layout, photoCount: 3, countdown: 7,
  backgroundColor: '#ffffff', lightingColor: '#ffffff', mirror: true
}));
check('POST /api/session', created.status === 201, `status ${created.status}`);
const session = created.body;
const auth = { 'x-session-token': session.sessionToken };

check(
  'share URL is built from PUBLIC_BASE_URL',
  String(session.publicUrl).startsWith(`${EXPECTED_PUBLIC_BASE}/`),
  session.publicUrl
);
const forged = await call(`/api/session/${session.id}`, { headers: { ...auth, host: 'evil.attacker.example' } });
check('forged Host does not change publicUrl', forged.body.publicUrl === session.publicUrl, forged.body.publicUrl);

let uploaded = 0;
for (let index = 0; index < 3; index += 1) {
  const res = await call(`/api/session/${session.id}/files/original/${index}`, {
    method: 'POST', headers: { ...auth, 'content-type': 'image/jpeg' }, body: jpeg
  });
  if (res.status === 201) uploaded += 1;
}
check('upload 3 originals', uploaded === 3, `${uploaded}/3`);

// A rejected upload must not leave a .part file behind (checked after the run
// against data/tmp) and must be reported as bad content, not as a lock.
const rejected = await call(`/api/session/${session.id}/files/original/1`, {
  method: 'POST', headers: { ...auth, 'content-type': 'image/jpeg' }, body: Buffer.from('not a jpeg at all')
});
check('a non-image body is rejected', rejected.status === 415, `status ${rejected.status}`);

const finalRes = await call(`/api/session/${session.id}/files/final/0`, {
  method: 'POST', headers: { ...auth, 'content-type': 'image/jpeg' }, body: jpeg
});
const previewRes = await call(`/api/session/${session.id}/files/preview/0`, {
  method: 'POST', headers: { ...auth, 'content-type': 'image/jpeg' }, body: jpeg
});
check('upload final + preview', finalRes.status === 201 && previewRes.status === 201);

const withQuery = await call(`/api/session/${session.id}/file/${finalRes.body.id}?token=${session.sessionToken}`);
check('session token in a query string is rejected', withQuery.status === 401, `status ${withQuery.status}`);
const viaHeader = await call(`/api/session/${session.id}/file/${finalRes.body.id}`, { headers: auth });
check('the same file loads with the header', viaHeader.status === 200, `status ${viaHeader.status}`);

const completed = await call(`/api/session/${session.id}/complete`, {
  method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: '{}'
});
check('POST /complete', completed.status === 202, `status ${completed.status}`);

const locked = await call(`/api/session/${session.id}/files/original/0`, {
  method: 'POST', headers: { ...auth, 'content-type': 'image/jpeg' }, body: jpeg
});
check('a completed session refuses further uploads', locked.status === 409, `status ${locked.status}`);

const publicSession = await call(`/api/public/${session.publicToken}`);
check('GET /api/public/:token', publicSession.status === 200, `status ${publicSession.status}`);
const publicFile = await call(`/api/public/${session.publicToken}/file/${finalRes.body.id}`);
check('GET public file', publicFile.status === 200 && publicFile.body.byteLength === jpeg.length, `${publicFile.body.byteLength} bytes`);

const zip = await fetch(`${BASE}/api/public/${session.publicToken}/download-all`);
const zipBytes = new Uint8Array(await zip.arrayBuffer());
check('GET download-all returns a ZIP', zip.status === 200 && zipBytes[0] === 0x50 && zipBytes[1] === 0x4b, `${zipBytes.byteLength} bytes`);

await call(`/api/session/${session.id}/share`, { method: 'DELETE', headers: auth });
const revoked = await call(`/api/public/${session.publicToken}`);
check('a revoked share link stops working', revoked.status === 404, `status ${revoked.status}`);

const noOrigin = await call('/api/booth/heartbeat', json({ cameraStatus: 'ready', boothStatus: 'ready' }));
check('heartbeat without an Origin header is refused', noOrigin.status === 403, `status ${noOrigin.status}`);
const withOrigin = await call('/api/booth/heartbeat', {
  method: 'POST', headers: { 'content-type': 'application/json', origin: BASE },
  body: JSON.stringify({ cameraStatus: 'ready', boothStatus: 'ready' })
});
check('heartbeat with a matching Origin is accepted', withOrigin.status === 204, `status ${withOrigin.status}`);

const noKey = await call('/api/stats');
check('stats without a key is rejected', noKey.status === 401, `status ${noKey.status}`);
const emptyHeader = await call('/api/stats', { headers: { 'x-local-admin-key': '', authorization: `Bearer v1.${KEY}` } });
check('an empty key header falls back to the Bearer token', emptyHeader.status === 200, `status ${emptyHeader.status}`);

const stats = await call('/api/stats', { headers: { 'x-local-admin-key': `v1.${KEY}` } });
check('stats with a key', stats.status === 200, `status ${stats.status}`);
if (stats.status === 200) {
  const { allTime, today } = stats.body;
  check(
    'lifetime counters are reported',
    typeof allTime.sessions === 'number' && typeof allTime.photos === 'number',
    `sessions ${allTime.sessions}, photos ${allTime.photos}, today ${today.sessions}`
  );
}

for (let i = 0; i < 12; i += 1) {
  await call('/api/stats', { headers: { 'x-local-admin-key': 'v1.definitely-wrong-key-value' } });
}
const throttled = await call('/api/stats', { headers: { 'x-local-admin-key': `v1.${KEY}` } });
check('guessing the operator key gets throttled', throttled.status === 429, `status ${throttled.status}`);

const passed = results.filter(r => r.pass).length;
console.log(`\n${passed}/${results.length} checks passed`);
process.exit(passed === results.length ? 0 : 1);

