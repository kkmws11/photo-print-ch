import { config as loadDotEnv } from 'dotenv';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import type { BoothConfig } from '@photo-booth/shared';

const rootDir = resolve(fileURLToPath(new URL('../../../', import.meta.url)));
// .env is read from the project root rather than the current working directory,
// so the booth boots identically from the repo root, from apps/server during
// `npm run dev`, and from `dist/` via `npm start`.
loadDotEnv({ path: resolve(rootDir, '.env') });
if (!process.env.LOCAL_ADMIN_KEY) {
  throw new Error(
    'LOCAL_ADMIN_KEY is required (at least 16 characters). Generate one with:\n' +
      '  node -e "console.log(require(\'crypto\').randomBytes(24).toString(\'base64url\'))"\n' +
      'and paste it into .env (see .env.example).'
  );
}
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATA_DIR: z.string().default('./data'),
  PUBLIC_BASE_URL: z.string().url().default('http://localhost:3000'),
  LOCAL_ADMIN_KEY: z.string().min(16),
  TLS_CERT_PATH: z.string().optional(),
  TLS_KEY_PATH: z.string().optional(),
  UPLOAD_MAX_BYTES: z.coerce.number().int().positive().default(30 * 1024 * 1024),
  CLEANUP_INTERVAL_MINUTES: z.coerce.number().int().min(1).default(15),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional()
});
const env = envSchema.parse(process.env);

// The booth reads its operator-facing config from config.json on every boot.
// Previously the file was parsed and cast blindly: a truncated file, a missing
// `event` block or an invalid `event.id` crashed the process with a raw
// TypeError from deep inside db.ts, which the operator sees as "the booth
// won't start" with no hint why. Validate up front and say exactly what is
// wrong instead.
const fileConfigSchema = z.object({
  event: z.object({
    id: z.string().min(1).max(80).regex(/^[A-Za-z0-9_-]{1,80}$/, 'event.id may only contain letters, digits, - and _'),
    name: z.string().min(1, 'event.name must not be empty')
  }),
  camera: z.object({
    resolution: z.string().min(1),
    mirror: z.boolean(),
    defaultDeviceId: z.string()
  }),
  countdown: z.array(z.number().int().min(1).max(30)).min(1),
  qrDownload: z.boolean(),
  sound: z.boolean(),
  defaultLayout: z.string().min(1),
  defaultBackground: z.string().min(1),
  retentionHours: z.number().int().min(1).max(8760),
  printEnabled: z.boolean().optional(),
  branding: z.object({
    logoUrl: z.string().optional(),
    logoUrls: z.array(z.string()).optional(),
    brandText: z.string().optional()
  }).passthrough().optional()
}).passthrough();
const readConfigJson = (): BoothConfig => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(resolve(rootDir, 'config.json'), 'utf8'));
  } catch (error) {
    throw new Error(`config.json could not be read or parsed: ${error instanceof Error ? error.message : String(error)}`);
  }
  const result = fileConfigSchema.safeParse(parsed);
  if (!result.success) {
    const issues = result.error.issues.map(issue => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`).join('\n');
    throw new Error(`config.json is invalid:\n${issues}`);
  }
  return result.data as BoothConfig;
};
const fileConfig = readConfigJson();
const dataDir = resolve(rootDir, env.DATA_DIR);

export const config = {
  ...env,
  rootDir,
  nodeEnv: env.NODE_ENV,
  dataDir,
  databasePath: resolve(dataDir, 'photo-booth.db'),
  storageRoot: resolve(dataDir, 'sessions'),
  tempStorageRoot: resolve(dataDir, 'tmp'),
  localOnly: true,
  fileConfig,
  publicBaseUrl: env.PUBLIC_BASE_URL.replace(/\/$/, ''),
  publicShareUrl: env.PUBLIC_BASE_URL.replace(/\/$/, '')
} as const;
