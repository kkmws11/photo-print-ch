import Database from 'better-sqlite3';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { LATEST_SCHEMA_VERSION, migrateDatabase } from './migrations.js';

const temporaryDirectories: string[] = [];

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) rmSync(directory, { recursive: true, force: true });
});

/**
 * A pre-token schema, i.e. what a booth from before migration 001 actually had
 * on disk. It has to be realistic: the migration runner repairs any *missing*
 * table from schema.sql, and schema.sql indexes columns such as
 * `sessions.created_at`, so a two-column stub is not a fair fixture.
 */
const LEGACY_SESSIONS = `
  CREATE TABLE sessions (
    id TEXT PRIMARY KEY,
    public_token TEXT NOT NULL UNIQUE,
    event_id TEXT NOT NULL DEFAULT 'event-default',
    status TEXT NOT NULL DEFAULT 'created',
    layout_id TEXT NOT NULL DEFAULT 'strip-3',
    layout_json TEXT NOT NULL DEFAULT '{}',
    photo_count INTEGER NOT NULL DEFAULT 3,
    countdown INTEGER NOT NULL DEFAULT 7,
    background_color TEXT NOT NULL DEFAULT '#ffffff',
    lighting_color TEXT NOT NULL DEFAULT '#ffffff',
    mirror INTEGER NOT NULL DEFAULT 1,
    frame_id TEXT,
    edit_json TEXT NOT NULL DEFAULT '{}',
    remote_sync_status TEXT NOT NULL DEFAULT 'local_only',
    final_file_id TEXT,
    failure_reason TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    completed_at TEXT
  );
  INSERT INTO sessions (id,public_token,created_at,updated_at)
    VALUES ('PB-20260925-AB12CD34','existing-public-token','2026-09-25T00:00:00.000Z','2026-09-25T00:00:00.000Z');
`;

describe('database migrations', () => {
  it('builds a working booth from an empty database file', async () => {
    // The first deploy on a new machine, and a wiped DATA_DIR, both open an empty
    // file. Every other test in this file starts from LEGACY_SESSIONS, so nothing
    // covered this path - and the migration runner used to crash here on
    // migration 001 with "duplicate column name: session_token", because
    // schema.sql already declares that column.
    const root = mkdtempSync(resolve(tmpdir(), 'photo-booth-fresh-'));
    temporaryDirectories.push(root);
    const database = new Database(resolve(root, 'photo-booth.db'));

    await migrateDatabase(database, {
      dataDir: root,
      migrationsPath: fileURLToPath(new URL('../../../database/migrations', import.meta.url)),
      schemaPath: fileURLToPath(new URL('../../../database/schema.sql', import.meta.url))
    });

    // schema.sql stamps its own version, so the numbered migrations - which would
    // add columns that are already there - must not have run on top of it.
    expect(database.pragma('user_version', { simple: true })).toBe(LATEST_SCHEMA_VERSION);

    for (const table of [
      'events',
      'sessions',
      'files',
      'upload_tokens',
      'downloads',
      'settings',
      'booth_status',
      'stats_baseline',
      'stats_counters',
      'print_jobs',
      'frame_defs'
    ]) {
      expect(
        database.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table),
        `table ${table} should exist on a fresh install`
      ).toBeTruthy();
    }

    const columns = (database.prepare('PRAGMA table_info(sessions)').all() as Array<{ name: string }>)
      .map((column) => column.name);
    expect(columns).toContain('session_token');
    expect(columns).toContain('share_revoked_at');

    // The rows db.ts seeds at boot have to be insertable straight away.
    database
      .prepare("INSERT OR IGNORE INTO events (id, name, settings_json, created_at) VALUES ('e','n','{}','t')")
      .run();
    expect(database.prepare('SELECT COUNT(*) AS count FROM events').get()).toEqual({ count: 1 });

    // A fresh install has nothing to back up.
    expect(() => readdirSync(resolve(root, 'backups'))).toThrow();
    database.close();
  });

  it('upgrades an existing database without changing session data', async () => {
    const root = mkdtempSync(resolve(tmpdir(), 'photo-booth-migration-'));
    temporaryDirectories.push(root);
    const databasePath = resolve(root, 'photo-booth.db');
    const database = new Database(databasePath);
    database.exec(`${LEGACY_SESSIONS}
      PRAGMA user_version=0;
    `);

    await migrateDatabase(database, {
      dataDir: root,
      migrationsPath: fileURLToPath(new URL('../../../database/migrations', import.meta.url)),
      schemaPath: fileURLToPath(new URL('../../../database/schema.sql', import.meta.url))
    });

    const row = database.prepare('SELECT id,public_token,session_token,share_revoked_at FROM sessions').get() as {
      id: string;
      public_token: string;
      session_token: string;
      share_revoked_at: string | null;
    };
    expect(row).toMatchObject({
      id: 'PB-20260925-AB12CD34',
      public_token: 'existing-public-token',
      session_token: 'existing-public-token',
      share_revoked_at: null
    });
    expect(database.pragma('user_version', { simple: true })).toBe(LATEST_SCHEMA_VERSION);
    expect(readdirSync(resolve(root, 'backups'))).toHaveLength(1);
    database.close();
  });

  it('turns print jobs off by default for upgraded booths', async () => {
    const root = mkdtempSync(resolve(tmpdir(), 'photo-booth-migration-'));
    temporaryDirectories.push(root);
    const database = new Database(resolve(root, 'photo-booth.db'));
    database.exec(`${LEGACY_SESSIONS}
      CREATE TABLE settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      INSERT INTO settings (key, value_json, updated_at) VALUES ('printEnabled', 'true', '2026-09-25T00:00:00.000Z');
      PRAGMA user_version=6;
    `);

    await migrateDatabase(database, {
      dataDir: root,
      migrationsPath: fileURLToPath(new URL('../../../database/migrations', import.meta.url)),
      schemaPath: fileURLToPath(new URL('../../../database/schema.sql', import.meta.url))
    });

    expect(database.prepare("SELECT value_json FROM settings WHERE key='printEnabled'").get()).toEqual({ value_json: 'false' });
    expect(database.pragma('user_version', { simple: true })).toBe(LATEST_SCHEMA_VERSION);
    database.close();
  });

  it('creates the stats baseline so a reset has somewhere to record', async () => {
    const root = mkdtempSync(resolve(tmpdir(), 'photo-booth-migration-'));
    temporaryDirectories.push(root);
    const database = new Database(resolve(root, 'photo-booth.db'));
    database.exec(`${LEGACY_SESSIONS}
      PRAGMA user_version=2;
    `);

    await migrateDatabase(database, {
      dataDir: root,
      migrationsPath: fileURLToPath(new URL('../../../database/migrations', import.meta.url)),
      schemaPath: fileURLToPath(new URL('../../../database/schema.sql', import.meta.url))
    });

    // Seeded at the epoch, so pre-reset history still counts towards the totals.
    const baseline = database.prepare('SELECT reset_at FROM stats_baseline WHERE id=1').get() as {
      reset_at: string;
    };
    expect(baseline.reset_at).toBe('1970-01-01T00:00:00.000Z');
    database.close();
  });

  it('recreates a table that went missing without inventing a new schema version', async () => {
    const root = mkdtempSync(resolve(tmpdir(), 'photo-booth-migration-'));
    temporaryDirectories.push(root);
    const database = new Database(resolve(root, 'photo-booth.db'));
    // A restored backup (or an older script) that kept `sessions` but lost the
    // operator tables. The old code only ever looked at `sessions`, decided the
    // database was "fine", and then crashed on the first query that needed
    // booth_status or stats_counters.
    database.exec(`${LEGACY_SESSIONS}
      PRAGMA user_version=0;
    `);

    await migrateDatabase(database, {
      dataDir: root,
      migrationsPath: fileURLToPath(new URL('../../../database/migrations', import.meta.url)),
      schemaPath: fileURLToPath(new URL('../../../database/schema.sql', import.meta.url))
    });

    for (const table of ['events', 'files', 'downloads', 'settings', 'booth_status', 'stats_baseline', 'stats_counters', 'frame_defs']) {
      expect(
        database.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table),
        `table ${table} should have been recreated`
      ).toBeTruthy();
    }
    // Repairing tables must not pretend a migration ran.
    expect(database.pragma('user_version', { simple: true })).toBe(LATEST_SCHEMA_VERSION);
    database.close();
  });

  it('rejects a database newer than the code supports', async () => {
    const root = mkdtempSync(resolve(tmpdir(), 'photo-booth-migration-'));
    temporaryDirectories.push(root);
    const database = new Database(resolve(root, 'photo-booth.db'));
    database.exec(`
      CREATE TABLE sessions (id TEXT PRIMARY KEY, public_token TEXT NOT NULL UNIQUE);
      PRAGMA user_version=${LATEST_SCHEMA_VERSION + 1};
    `);

    await expect(
      migrateDatabase(database, {
        dataDir: root,
        migrationsPath: fileURLToPath(new URL('../../../database/migrations', import.meta.url)),
        schemaPath: fileURLToPath(new URL('../../../database/schema.sql', import.meta.url))
      })
    ).rejects.toThrow(/newer than supported/);
    database.close();
  });
});
