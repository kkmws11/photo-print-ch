import { readdir, stat, unlink, rm } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { config } from './config.js';
import { db, getBoothConfig } from './db.js';
import { logger } from './logger.js';
import { removeAsset, type StoredType } from './storage.js';

/** Abandoned `.part` files younger than this may still belong to a live upload. */
const TEMP_MAX_AGE_MS = 3_600_000;

async function removeSessionFiles(sessionId: string) {
  // Stored locations are relative to the storage root (or a legacy absolute path
  // from another machine), so they always go through the storage resolver.
  const files = db.prepare(`SELECT f.local_path,f.filename,f.type,f.session_id,s.event_id
    FROM files f JOIN sessions s ON s.id=f.session_id WHERE f.session_id=?`).all(sessionId) as
    Array<{local_path:string|null;filename:string;type:StoredType;session_id:string;event_id:string}>;
  for (const file of files) await removeAsset(file);
  // Removing the files but not the directories left hundreds of empty husks
  // behind under events/<event>/sessions/ on this machine. Only the directory
  // that belongs to this exact session is removed, and only inside the storage
  // root.
  const row = db.prepare('SELECT event_id FROM sessions WHERE id=?').get(sessionId) as { event_id: string } | undefined;
  if (row?.event_id) {
    const dir = resolve(config.storageRoot, 'events', row.event_id, 'sessions', sessionId);
    const inside = relative(config.storageRoot, dir);
    if (inside && inside !== '..' && !inside.startsWith(`..${sep}`) && !isAbsolute(inside)) {
      await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
  }
  db.prepare('DELETE FROM sessions WHERE id=?').run(sessionId);
}

/** Partially written uploads left behind by a failed or interrupted request. */
async function sweepTempFiles(): Promise<number> {
  const names = await readdir(config.tempStorageRoot).catch(() => [] as string[]);
  let removed = 0;
  for (const name of names) {
    if (!name.endsWith('.part')) continue;
    const path = join(config.tempStorageRoot, name);
    const info = await stat(path).catch(() => null);
    if (info && Date.now() - info.mtimeMs > TEMP_MAX_AGE_MS) {
      if (await unlink(path).then(() => true).catch(() => false)) removed += 1;
    }
  }
  return removed;
}

/**
 * A session whose print request has not reached a terminal state yet must
 * survive the retention sweep: deleting it cascades into print_jobs and the
 * guest's pending order silently vanishes before the staff member scans it.
 * Cancelling (or completing) the job in the queue lets retention act again.
 */
const ACTIVE_PRINT_JOB = `NOT EXISTS (
  SELECT 1 FROM print_jobs p
  WHERE p.session_id = sessions.id
    AND p.status IN ('pending_scan', 'queued', 'printing')
)`;

function expiredSessions(retentionHours: number) {
  const expiry = new Date(Date.now() - retentionHours * 3_600_000).toISOString();
  const abandoned = db.prepare(`SELECT id FROM sessions WHERE status IN ('created','capturing','processing') AND updated_at<? AND ${ACTIVE_PRINT_JOB}`).all(expiry) as Array<{id:string}>;
  // Finished sessions used to be exempt, so `retentionHours` never freed a
  // single guest photo and the booth filled up until the disk was full.
  const finished = db.prepare(`SELECT id FROM sessions WHERE status='completed' AND completed_at IS NOT NULL AND completed_at<? AND ${ACTIVE_PRINT_JOB}`).all(expiry) as Array<{id:string}>;
  return { abandoned, finished };
}

export function startCleanup() {
  const cleanup = async () => {
    try {
      const result = await runCleanupOnce();
      logger.info('Cleanup completed',{driver:'filesystem',removedAbandonedSessions:result.abandoned,removedExpiredSessions:result.expired,removedTempFiles:result.removedTempFiles,retentionHours:Math.max(1, getBoothConfig().retentionHours),storageRoot:config.storageRoot});
    } catch (error) {
      logger.error('Cleanup failed',{message:error instanceof Error?error.message:String(error)});
    }
  };
  setTimeout(() => void cleanup(), 30_000).unref();
  setInterval(() => void cleanup(), config.CLEANUP_INTERVAL_MINUTES * 60_000).unref();
}

/** Exposed so the operator (and the test suite) can force a pass on demand. */
export const runCleanupOnce = async () => {
  const retention = Math.max(1, getBoothConfig().retentionHours);
  const { abandoned, finished } = expiredSessions(retention);
  for (const session of abandoned) await removeSessionFiles(session.id);
  for (const session of finished) await removeSessionFiles(session.id);
  const removedTempFiles = await sweepTempFiles();
  return { abandoned: abandoned.length, expired: finished.length, removedTempFiles };
};
