import type Database from 'better-sqlite3';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const LATEST_SCHEMA_VERSION = 10;

/** Every table the running code expects to exist. */
const REQUIRED_TABLES = [
  'events',
  'sessions',
  'files',
  'downloads',
  'settings',
  'booth_status',
  'stats_baseline',
  'stats_counters',
  'print_jobs',
  'frame_defs'
] as const;

type MigrationOptions = {
  dataDir: string;
  migrationsPath: string;
  schemaPath: string;
};

export async function migrateDatabase(db: Database.Database, options: MigrationOptions) {
  const currentVersion = Number(db.pragma('user_version', { simple: true }));
  if (currentVersion > LATEST_SCHEMA_VERSION) {
    throw new Error(`Database schema v${currentVersion} is newer than supported schema v${LATEST_SCHEMA_VERSION}`);
  }

  const tableExists = (name: string) =>
    Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name));

  // A booth on a brand-new machine - a first deploy, or a wiped DATA_DIR - opens
  // an empty database file. schema.sql is the complete, self-contained definition
  // of the *latest* version: every column that migrations 001-005 add is already
  // declared in it, and the file ends by stamping its own `user_version`. So it is
  // applied whole here, and the numbered migrations are skipped.
  //
  // Replaying only its CREATE TABLE statements and then running the numbered
  // migrations (what this used to do) killed every fresh install on migration 001
  // with "duplicate column name: session_token", because schema.sql already
  // declares that column.
  const isEmptyDatabase = !db
    .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
    .get();
  if (isEmptyDatabase) {
    db.exec(readFileSync(options.schemaPath, 'utf8'));
    const uncreated = REQUIRED_TABLES.filter((name) => !tableExists(name));
    if (uncreated.length) {
      throw new Error(
        `A new database was created from schema.sql but table(s) ${uncreated.join(', ')} are still missing`
      );
    }
    return;
  }

  const missing = REQUIRED_TABLES.filter((name) => !tableExists(name));
  if (missing.length) {
    // Deciding "this is a new database" by looking at `sessions` alone left
    // half-created databases (a restored backup missing one table, a script that
    // only made sessions) to crash on the first query instead of self-healing.
    //
    // Only the CREATE TABLE statements are replayed. Indexes and seed rows in
    // schema.sql reference columns that the numbered migrations below are
    // responsible for adding, so running the whole file here would fail against
    // an older `sessions` table - and every statement is IF NOT EXISTS, so
    // replaying it is a no-op for tables that are already there.
    const schema = readFileSync(options.schemaPath, 'utf8')
      .replace(/^\s*--.*$/gm, '')
      .split(';')
      .map((statement) => statement.trim())
      .filter((statement) => /^CREATE\s+TABLE\b/i.test(statement));
    for (const statement of schema) db.exec(`${statement};`);
    const stillMissing = REQUIRED_TABLES.filter((name) => !tableExists(name));
    if (stillMissing.length) {
      throw new Error(
        `Database is missing required table(s): ${stillMissing.join(', ')} and schema.sql could not recreate them`
      );
    }
    console.warn(
      `Database was missing table(s) ${missing.join(', ')}; recreated them from schema.sql.`
    );
  }

  if (currentVersion === LATEST_SCHEMA_VERSION) return;

  const backupDirectory = resolve(options.dataDir, 'backups');
  mkdirSync(backupDirectory, { recursive: true });
  const stamp = new Date().toISOString().replaceAll(':', '-');
  const backupPath = resolve(backupDirectory, `photo-booth-v${currentVersion}-${stamp}.db`);
  await db.backup(backupPath);

  const migrations = readdirSync(options.migrationsPath)
    .map((name) => ({ name, version: Number.parseInt(name, 10) }))
    .filter((migration) => Number.isInteger(migration.version) && migration.version > currentVersion)
    .sort((left, right) => left.version - right.version);

  let expectedVersion = currentVersion + 1;
  // Table-rebuilding migrations (008 above all) rely on foreign keys being off:
  // the dropped `files` table has children (downloads, print_jobs,
  // upload_tokens) that must NOT cascade on the implicit delete inside
  // DROP TABLE. PRAGMA foreign_keys cannot change inside a transaction, so it
  // is toggled here, before any migration transaction opens.
  const foreignKeysWereOn = Number(db.pragma('foreign_keys', { simple: true })) === 1;
  if (foreignKeysWereOn) db.pragma('foreign_keys = OFF');
  try {
    for (const migration of migrations) {
      if (migration.version !== expectedVersion) {
        throw new Error(`Missing database migration ${expectedVersion}; found ${migrations.map((item) => item.name).join(', ') || 'none'}`);
      }
      const sql = readFileSync(resolve(options.migrationsPath, migration.name), 'utf8');
      db.transaction(() => {
        db.exec(sql);
        db.pragma(`user_version = ${migration.version}`);
      })();
      expectedVersion += 1;
    }
  } finally {
    if (foreignKeysWereOn) db.pragma('foreign_keys = ON');
  }
}
