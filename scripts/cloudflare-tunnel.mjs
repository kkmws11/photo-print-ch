/**
 * One-command public booth: app + Cloudflare Tunnel.
 *
 *   node scripts/cloudflare-tunnel.mjs              quick tunnel (default)
 *   node scripts/cloudflare-tunnel.mjs --mode named stable hostname from .env
 *   node scripts/cloudflare-tunnel.mjs --build      force a rebuild first
 *   node scripts/cloudflare-tunnel.mjs --no-build   fail instead of building
 *   node scripts/cloudflare-tunnel.mjs --open       open the public URL in a browser
 *   node scripts/cloudflare-tunnel.mjs --port 3000  origin port (default: PORT from .env)
 *
 * Why this order: the server reads PUBLIC_BASE_URL once at boot (it is the
 * single source of truth for every share link and QR code) and dotenv never
 * overwrites variables already present in the process environment. So in
 * quick mode the launcher must learn the trycloudflare.com URL *before*
 * starting the server, then inject it (plus TRUST_PROXY=1 and no app-level
 * TLS) into the server's environment. Editing .env for a URL that changes
 * on every run is exactly what this avoids.
 *
 * Quick tunnels are for testing/ad-hoc events: Cloudflare hands out a new
 * random hostname per run, and share links/QR codes from a previous run
 * stop working when the tunnel stops. For an event that needs one stable
 * address all day (and across restarts), use --mode named with a real
 * domain routed through a named tunnel instead - see docs/DEPLOYMENT.md.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { lookup } from 'node:dns/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const serverEntry = resolve(rootDir, 'apps/server/dist/index.js');
const webEntry = resolve(rootDir, 'apps/web/dist/index.html');
const sharedEntry = resolve(rootDir, 'packages/shared/dist/index.js');
const isWindows = process.platform === 'win32';

// ---------------------------------------------------------------------------
// tiny .env reader (same approach as scripts/smoke-test.mjs): enough for the
// few keys this launcher needs, without booting the server just to ask.
const readDotEnv = () => {
  const values = {};
  try {
    for (const line of readFileSync(resolve(rootDir, '.env'), 'utf8').split(/\r?\n/)) {
      const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
      if (match) values[match[1]] = match[2].trim().replace(/^"(.*)"$/, '$1');
    }
  } catch { /* no .env: fall back to process.env / defaults below */ }
  return values;
};
const dotEnv = readDotEnv();
const envValue = (name) => process.env[name] || dotEnv[name] || '';

// ---------------------------------------------------------------------------
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : '';
};
const mode = option('--mode') || 'quick';
if (!['quick', 'named'].includes(mode)) {
  console.error(`[tunnel] unknown --mode "${mode}" (expected "quick" or "named")`);
  process.exit(2);
}
const port = Number(option('--port') || envValue('PORT') || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error(`[tunnel] invalid port "${option('--port')}"`);
  process.exit(2);
}
const urlTimeoutMs = Number(option('--timeout') || 60) * 1000;
const originUrl = `http://127.0.0.1:${port}`;

const fail = (message) => {
  console.error(`[tunnel] ERROR: ${message}`);
  process.exit(1);
};

// ---------------------------------------------------------------------------
// cloudflared: prefer the well-known Windows install paths so the launcher
// still works when the operator terminal does not have it on PATH.
const resolveCloudflared = () => {
  const candidates = isWindows
    ? [
        resolve('C:/Program Files (x86)/cloudflared/cloudflared.exe'),
        resolve('C:/Program Files/cloudflared/cloudflared.exe'),
        'cloudflared'
      ]
    : ['cloudflared'];
  for (const candidate of candidates) {
    if (candidate.includes('/') && !existsSync(candidate)) continue;
    const probe = spawnSync(candidate, ['--version'], { encoding: 'utf8', windowsHide: true });
    if (probe.status === 0 && /cloudflared/.test(`${probe.stdout}${probe.stderr}`)) {
      return { command: candidate, version: `${probe.stdout}${probe.stderr}`.trim().split(/\r?\n/)[0] };
    }
  }
  return null;
};

// ---------------------------------------------------------------------------
// process plumbing: forward output with a prefix, and treat "any child
// died" as "shut everything down" so a dead tunnel never leaves a booth
// running at a stale localhost settings, or vice versa.
const children = new Set();
let shuttingDown = false;
let exitCode = 1;

const tag = (name) => `[${name}]`;
const prefixStream = (stream, name, write) => {
  let buffer = '';
  stream?.on('data', (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) write(`${tag(name)} ${line}\n`);
  });
  stream?.on('end', () => { if (buffer) write(`${tag(name)} ${buffer}\n`); });
};

const stopChild = (child) => {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  try { child.kill('SIGTERM'); } catch { /* already gone */ }
  setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* already gone */ } }, 5000).unref();
};

const shutdown = (code, reason) => {
  if (shuttingDown) return;
  shuttingDown = true;
  exitCode = code;
  if (reason) console.log(`[tunnel] ${reason}`);
  for (const child of children) stopChild(child);
  // Exit once every child has actually gone; the 5s fallback stops a hung
  // grandchild from keeping this launcher (and the terminal) alive.
  const poll = setInterval(() => {
    if (children.size === 0) {
      clearInterval(poll);
      process.exit(exitCode);
    }
  }, 100);
  setTimeout(() => process.exit(exitCode), 5000);
};

const track = (child, name) => {
  children.add(child);
  child.on('exit', (code, signal) => {
    children.delete(child);
    if (!shuttingDown) {
      shutdown(code ?? 1, `${name} exited (${signal ? `signal ${signal}` : `code ${code}`}); stopping the rest.`);
    }
  });
  return child;
};

for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK']) {
  process.on(signal, () => shutdown(0, 'stopping booth and tunnel...'));
}

// ---------------------------------------------------------------------------
const portResponds = async () => {
  try {
    await fetch(`${originUrl}/`, { signal: AbortSignal.timeout(800) });
    return true;
  } catch {
    return false;
  }
};

const waitFor = async (label, url, timeoutMs, accept) => {
  const deadline = Date.now() + timeoutMs;
  let lastError = 'no response yet';
  while (Date.now() < deadline && !shuttingDown) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (accept(response.status)) return response;
      lastError = `HTTP ${response.status}`;
    } catch (error) {
      lastError = error.cause?.code ?? error.message;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`${label} did not become ready at ${url} (${lastError})`);
};

const openBrowser = (url) => {
  const [command, argv] = isWindows
    ? ['cmd', ['/c', 'start', '', url]]
    : process.platform === 'darwin'
      ? ['open', [url]]
      : ['xdg-open', [url]];
  spawn(command, argv, { detached: true, stdio: 'ignore', windowsHide: true }).unref();
};

// ---------------------------------------------------------------------------
// The server imports @photo-booth/shared through the npm-workspaces
// junction in node_modules. That junction stores an absolute path, so it
// silently breaks when the repo folder is moved/renamed and the server
// then dies with ERR_MODULE_NOT_FOUND - which looks exactly like a tunnel
// failure from the operator's chair. Probe the real import and let
// `npm install` re-link it instead of making the operator debug Node's
// resolver during an event setup.
const sharedResolves = () => {
  const probe = spawnSync(
    process.execPath,
    ['--input-type=module', '--eval', "await import('@photo-booth/shared')"],
    { cwd: rootDir, windowsHide: true, encoding: 'utf8' }
  );
  return probe.status === 0;
};

const runNpm = (argv, label) => {
  console.log(`[tunnel] ${label}`);
  const result = isWindows
    ? spawnSync(`npm ${argv.join(' ')}`, { cwd: rootDir, stdio: 'inherit', shell: true })
    : spawnSync('npm', argv, { cwd: rootDir, stdio: 'inherit' });
  if (result.status !== 0) fail(`${label} failed; see output above.`);
};

const ensureDependencies = () => {
  if (sharedResolves()) return;
  if (flag('--no-install')) {
    fail('@photo-booth/shared does not resolve (stale workspace link after moving this folder?). Run `npm install` in the project root, then retry.');
  }
  // Covers both cases behind the same symptom: node_modules missing on a
  // fresh checkout, and a stale workspace junction after the folder moved.
  // If only packages/shared/dist is missing, ensureBuild() below builds it.
  runNpm(['install'], 'repairing workspace links (npm install)...');
};

const ensureBuild = () => {
  const built = existsSync(serverEntry) && existsSync(webEntry) && existsSync(sharedEntry);
  if (built && !flag('--build')) return;
  if (!built && flag('--no-build')) {
    fail('no production build found (apps/server/dist or apps/web/dist missing). Run `npm run build` first, or drop --no-build.');
  }
  runNpm(['run', 'build'], 'building app (npm run build)...');
};

const publicBaseUrlForNamed = () => {
  const url = envValue('PUBLIC_BASE_URL').replace(/\/$/, '');
  let parsed;
  try { parsed = new URL(url); } catch { parsed = null; }
  if (!parsed || !/^(https?):$/.test(parsed.protocol)) {
    fail('named mode needs a valid PUBLIC_BASE_URL in .env (e.g. https://booth.example.com).');
  }
  if (parsed.protocol !== 'https:' || ['localhost', '127.0.0.1', '0.0.0.0'].includes(parsed.hostname)) {
    fail(`named mode needs an https PUBLIC_BASE_URL on a real hostname, got "${url}". Use --mode quick for a throwaway trycloudflare.com address.`);
  }
  return url;
};

// Quick mode only: start cloudflared first and wait for it to print the
// assigned hostname. The tunnel tolerates the origin being down (it keeps
// retrying the connection), which is what makes this ordering possible.
let tunnelChild = null;
const startQuickTunnelAttempt = (cloudflared) => new Promise((resolveUrl, rejectUrl) => {
  console.log(`[tunnel] starting quick tunnel -> ${originUrl}`);
  const child = spawn(cloudflared.command, ['tunnel', '--url', originUrl, '--no-autoupdate'], { cwd: rootDir, windowsHide: true });
  tunnelChild = child;
  let settled = false;
  // Two independent reads of the same stream: `buffer` exists only so the
  // URL regex still matches if cloudflared splits the hostname across
  // chunks (kept short - a hostname is ~40 chars), while prefixStream
  // forwards complete lines to the operator.
  let buffer = '';
  const onData = (chunk) => {
    buffer += chunk.toString();
    const found = buffer.match(/https:\/\/[a-z0-9][a-z0-9-]*\.trycloudflare\.com/i);
    if (buffer.length > 4096) buffer = buffer.slice(-512);
    if (found && !settled) {
      settled = true;
      resolveUrl({ child, url: found[0].replace(/\/$/, '') });
    }
  };
  child.stdout?.on('data', onData);
  child.stderr?.on('data', onData);
  prefixStream(child.stdout, 'tunnel', (line) => process.stdout.write(line));
  prefixStream(child.stderr, 'tunnel', (line) => process.stderr.write(line));
  const failAttempt = (error) => {
    if (settled) return;
    settled = true;
    stopChild(child);
    rejectUrl(error);
  };
  child.on('exit', (code) => {
    failAttempt(new Error(`cloudflared exited (code ${code}) before handing out a URL. Check the [tunnel] log lines above (often: no internet/DNS, a 429 rate-limit from quick-tunnel provisioning, or cloudflared too old).`));
  });
  child.on('error', (error) => failAttempt(error));
  setTimeout(() => {
    failAttempt(new Error(`no trycloudflare.com URL within ${urlTimeoutMs / 1000}s. Check the [tunnel] log lines above.`));
  }, urlTimeoutMs).unref();
});

const startQuickTunnel = async () => {
  const cloudflared = resolveCloudflared();
  if (!cloudflared) {
    throw new Error('cloudflared was not found. Install it (https://developers.cloudflare.com/cloudflare-one/connectors/cloudflare-tunnel/downloads/) and retry.');
  }
  console.log(`[tunnel] ${cloudflared.version}`);
  // Quick-tunnel provisioning is rate-limited (HTTP 429 seen in practice
  // after a few rapid restarts). Retrying with a pause turns a dead setup
  // into a delayed one; once a URL exists, tunnel death is fatal instead
  // (track() below), because the server's PUBLIC_BASE_URL is already that
  // URL and silently swapping tunnels would strand every share link.
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    if (shuttingDown) throw lastError ?? new Error('stopped before the tunnel was ready');
    try {
      const { child, url } = await startQuickTunnelAttempt(cloudflared);
      if (child.exitCode !== null) throw new Error('cloudflared exited right after handing out a URL');
      track(child, 'tunnel');
      return url;
    } catch (error) {
      lastError = error;
      if (attempt < 3 && !shuttingDown) {
        console.log(`[tunnel] attempt ${attempt} failed: ${error.message}`);
        console.log('[tunnel] retrying in 10s (quick-tunnel provisioning is rate-limited)...');
        await new Promise((r) => setTimeout(r, 10_000));
      }
    }
  }
  throw lastError;
};

// ---------------------------------------------------------------------------
const startServer = (publicBaseUrl) => {
  // dotenv does not overwrite existing process.env keys, so these injected
  // values win over .env for this run only. TLS is cleared because the
  // tunnel terminates HTTPS at the edge and expects a plain-http origin;
  // leaving app certs in place would hand the tunnel an HTTPS origin
  // speaking HTTP. TRUST_PROXY=1 records that the immediate proxy (the
  // tunnel) is trusted, per .env.example.
  const child = track(
    spawn(process.execPath, [serverEntry], {
      cwd: rootDir,
      windowsHide: true,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        PORT: String(port),
        PUBLIC_BASE_URL: publicBaseUrl,
        TRUST_PROXY: '1',
        TLS_CERT_PATH: '',
        TLS_KEY_PATH: ''
      }
    }),
    'server'
  );
  prefixStream(child.stdout, 'server', (line) => process.stdout.write(line));
  prefixStream(child.stderr, 'server', (line) => process.stderr.write(line));
  return child;
};

const banner = (publicBaseUrl) => {
  const lines = [
    '',
    '  ============================================================',
    `   Booth (public):  ${publicBaseUrl}`,
    `   Booth (local):   ${originUrl}`,
    '  ============================================================',
    mode === 'quick'
      ? '  Quick tunnel: this URL changes on every restart.'
      : '  Named tunnel: this address stays the same across restarts.',
    '  Guests: open the public URL, or scan a QR code from a photo.',
    "  Press Ctrl+C once to stop the booth and the tunnel.",
    ''
  ];
  console.log(lines.join('\n'));
};

// ---------------------------------------------------------------------------
try {
  if (await portResponds()) {
    fail(`${originUrl} already answers. Stop the running booth first (its PUBLIC_BASE_URL is already fixed), then re-run this launcher.`);
  }
  ensureDependencies();
  ensureBuild();

  let publicBaseUrl;
  if (mode === 'quick') {
    publicBaseUrl = await startQuickTunnel();
    console.log(`[tunnel] public URL assigned: ${publicBaseUrl}`);
  } else {
    publicBaseUrl = publicBaseUrlForNamed();
    // The named tunnel itself is intentionally not managed here: it either
    // runs as the cloudflared Windows service / dashboard connector, or the
    // operator starts it separately. Only its origin is our concern.
    console.log(`[tunnel] named mode: expecting an external tunnel already pointing at ${originUrl}`);
    try {
      await lookup(new URL(publicBaseUrl).hostname);
    } catch {
      console.log(`[tunnel] WARNING: ${new URL(publicBaseUrl).hostname} does not resolve yet - check the tunnel route/DNS in the Cloudflare dashboard.`);
    }
  }

  startServer(publicBaseUrl);
  await waitFor('local server', `${originUrl}/`, 30_000, (status) => status < 600);
  console.log(`[tunnel] local server is up at ${originUrl}`);

  if (mode === 'quick') {
    try {
      await waitFor('public tunnel URL', `${publicBaseUrl}/`, 30_000, (status) => status === 200);
      console.log('[tunnel] public URL check passed');
    } catch (error) {
      console.log(`[tunnel] WARNING: ${error.message}`);
      console.log('[tunnel] The booth is running locally; give the tunnel a moment, then open the public URL again.');
    }
  }

  banner(publicBaseUrl);
  if (flag('--open')) openBrowser(publicBaseUrl);

  // Park until track()/signal handlers above shut everything down.
  await new Promise(() => {});
} catch (error) {
  shutdown(1, `[tunnel] ERROR: ${error.message}`);
}
