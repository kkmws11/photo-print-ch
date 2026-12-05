/**
 * One-off repair for databases written before asset locations became relative.
 *
 * `files.local_path` used to hold a machine-specific absolute path
 * (e.g. /home/kai/project/photo/data/sessions/...). Moving the project, changing
 * DATA_DIR or restoring a backup onto another machine left every row pointing at
 * a directory that no longer exists, so all photos 404'd even though the bytes
 * were still on disk. This rewrites those rows to the canonical path that the
 * storage resolver rebuilds from each row's own coordinates.
 *
 * Safe to run repeatedly: rows that are already relative are left alone, and the
 * whole pass runs inside a transaction.
 *
 *   npm run storage:migrate
 */
import Database from 'better-sqlite3';
import { existsSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { config } from './config.js';
import { closeDatabase, db } from './db.js';

const storageRoot = config.storageRoot;
const rows = db
  .prepare(
    `SELECT f.id, f.local_path, f.filename, f.type, f.session_id, s.event_id
     FROM files f JOIN sessions s ON s.id = f.session_id
     WHERE f.local_path IS NOT NULL AND f.local_path <> ''`
  )
  .all() as Array<{
  id: string;
  local_path: string;
  filename: string;
  type: string;
  session_id: string;
  event_id: string;
}>;

const folderFor = (type: string) =>
  type === 'original' || type === 'final' || type === 'preview' ? `${type}/` : '';

let converted = 0;
let alreadyRelative = 0;
let orphaned = 0;

const update = db.prepare('UPDATE files SET local_path=? WHERE id=?');
db.transaction(() => {
  for (const row of rows) {
    if (!isAbsolute(row.local_path)) {
      alreadyRelative += 1;
      continue;
    }
    const relative = `events/${row.event_id}/sessions/${row.session_id}/${folderFor(row.type)}${row.filename}`;
    if (!existsSync(join(storageRoot, relative))) orphaned += 1;
    update.run(relative, row.id);
    converted += 1;
  }
})();

console.log(
  [
    `Storage root: ${storageRoot}`,
    `Rows inspected:        ${rows.length}`,
    `Absolute -> relative:  ${converted}`,
    `Already relative:      ${alreadyRelative}`,
    `Missing on disk:       ${orphaned} (paths repaired, files need restoring)`
  ].join('\n')
);

// A fresh open of the same file proves the result is a readable database.
const verify = new Database(config.databasePath, { readonly: true });
const total = verify.prepare('SELECT COUNT(*) AS count FROM files').get() as { count: number };
verify.close();
console.log(`Verification: ${total.count} file rows readable, schema v${Number(db.pragma('user_version', { simple: true }))}.`);
closeDatabase();
