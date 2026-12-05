import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import type { BoothBranding, BoothConfig, PublicBoothConfig } from '@photo-booth/shared';
import { brandingLogoUrls, brandingText } from '@photo-booth/shared';
import { LATEST_SCHEMA_VERSION, migrateDatabase } from './migrations.js';

mkdirSync(dirname(config.databasePath), { recursive: true });
export const db: Database.Database = new Database(config.databasePath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

const projectRoot = fileURLToPath(new URL('../../../', import.meta.url));
await migrateDatabase(db, {
  dataDir: config.dataDir,
  migrationsPath: resolve(projectRoot, 'database/migrations'),
  schemaPath: resolve(projectRoot, 'database/schema.sql')
});
if (Number(db.pragma('user_version', { simple: true })) < LATEST_SCHEMA_VERSION) {
  throw new Error('Database migrations did not reach the latest schema version');
}

const now = new Date().toISOString();
db.prepare(`INSERT OR IGNORE INTO events (id, name, settings_json, created_at) VALUES (?, ?, '{}', ?)`)
  .run(config.fileConfig.event.id, config.fileConfig.event.name, now);
const existingSettings = db.prepare('SELECT COUNT(*) AS count FROM settings').get() as { count: number };
if (existingSettings.count === 0) {
  const insert = db.prepare('INSERT INTO settings (key, value_json, updated_at) VALUES (?, ?, ?)');
  db.transaction(() => {
    for (const [key, value] of Object.entries(config.fileConfig)) insert.run(key, JSON.stringify(value), now);
  })();
}
db.prepare(`INSERT OR IGNORE INTO booth_status (id, camera_status, booth_status, updated_at) VALUES (1, 'unknown', 'offline', ?)`).run(now);

export function getBoothConfig(): BoothConfig {
  const rows = db.prepare('SELECT key,value_json FROM settings').all() as Array<{ key: string; value_json: string }>;
  const config = Object.fromEntries(rows.map((row) => [row.key, JSON.parse(row.value_json)])) as BoothConfig;
  // Stored settings may predate multi-logo (`branding.logoUrl`) or exceed the
  // cap after a manual edit. Normalise on every read: one logo field, always
  // `logoUrls`, never more than MAX_BRANDING_LOGOS.
  if (config.branding !== undefined) {
    const raw = config.branding as BoothBranding;
    const text = brandingText(raw);
    config.branding = { logoUrls: brandingLogoUrls(raw), ...(text ? { brandText: text } : {}) };
  }
  if (Array.isArray(config.countdown)) {
    const valid = config.countdown.filter((s) => typeof s === 'number' && s >= 7);
    config.countdown = valid.length > 0 ? valid : [7, 10, 15];
  }
  // Booths that predate the overlay-frame system have no framesEnabled key in
  // their settings table — treat them as enabled so only opted-out booths hide
  // the collection frames.
  if (config.framesEnabled === undefined) config.framesEnabled = true;
  // Old databases have no email keys. Normalise them so the settings screen
  // always receives the complete shape it needs to save back.
  if (config.emailEnabled === undefined) config.emailEnabled = false;
  if (config.emailTo === undefined) config.emailTo = '';
  if (config.emailFrom === undefined) config.emailFrom = '';
  return config;
}

/** Shared config safe to send to guests — the operator's addresses stay private. */
export function publicBoothConfig(): PublicBoothConfig {
  const { emailTo, emailFrom, ...rest } = getBoothConfig();
  return { ...rest, emailRecipientConfigured: Boolean(emailTo?.trim()) };
}

export function closeDatabase() {
  if (db.open) db.close();
}
