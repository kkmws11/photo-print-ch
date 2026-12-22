import { statSync } from 'node:fs';
import { findFile } from './sessions.js';
import { resolveAssetPath } from './storage.js';
import { randomBytes } from 'node:crypto';
import type { Response } from 'express';
import type { PrintJobDto, PrintJobStatus } from '@photo-booth/shared';
import { db } from './db.js';
import { HttpError, now } from './util.js';

// In-memory registry for Server-Sent Events subscribers per session
const sseSubscribers = new Map<string, Set<Response>>();
const sseClients = new Map<string, number>();

export function addPrintSseSubscriber(sessionId: string, res: Response, client = 'unknown') {
  let set = sseSubscribers.get(sessionId);
  if ((set?.size ?? 0) >= 12 || (sseClients.get(client) ?? 0) >= 64) throw new HttpError(429, 'TOO_MANY_CONNECTIONS', 'Too many print status connections.');
  sseClients.set(client, (sseClients.get(client) ?? 0) + 1);
  if (!set) {
    set = new Set();
    sseSubscribers.set(sessionId, set);
  }
  set.add(res);

  res.once('close', () => {
    const count = (sseClients.get(client) ?? 1) - 1;
    if (count) sseClients.set(client, count); else sseClients.delete(client);
    const current = sseSubscribers.get(sessionId);
    if (current) {
      current.delete(res);
      if (current.size === 0) {
        sseSubscribers.delete(sessionId);
      }
    }
  });
}

export function notifyPrintSubscribers(_sessionId: string) {
  for (const sessionId of sseSubscribers.keys()) notifySession(sessionId);
}

function notifySession(sessionId: string) {
  const subscribers = sseSubscribers.get(sessionId);
  if (!subscribers || subscribers.size === 0) return;

  const job = getPrintJobBySessionId(sessionId);
  const data = `data: ${JSON.stringify(job)}\n\n`;

  for (const res of subscribers) {
    try {
      if (!res.write(data)) res.destroy();
    } catch {
      // Ignore write errors to closed streams
    }
  }
}

interface PrintJobRow {
  id: string;
  session_id: string;
  file_id: string | null;
  queue_number: number;
  status: PrintJobStatus;
  notes: string | null;
  created_at: string;
  scanned_at: string | null;
  completed_at: string | null;
  public_token?: string;
  filename?: string;
}

function calculateQueueAhead(queueNumber: number): number {
  if (!queueNumber || queueNumber <= 0) return 0;
  const countRow = db.prepare(`
    SELECT COUNT(*) AS count
    FROM print_jobs
    WHERE status IN ('queued', 'printing')
      AND queue_number > 0
      AND queue_number < ?
  `).get(queueNumber) as { count: number };
  return countRow?.count ?? 0;
}

function mapRowToDto(row: PrintJobRow): PrintJobDto {
  const queueAhead = row.status === 'queued' || row.status === 'printing'
    ? calculateQueueAhead(row.queue_number)
    : 0;

  return {
    id: row.id,
    sessionId: row.session_id,
    publicToken: row.public_token,
    fileId: row.file_id,
    queueNumber: row.queue_number,
    status: row.status,
    notes: row.notes,
    createdAt: row.created_at,
    scannedAt: row.scanned_at,
    completedAt: row.completed_at,
    imageUrl: row.public_token && row.file_id ? `/api/public/${row.public_token}/file/${row.file_id}` : undefined,
    queueAhead
  };
}

export function getPrintJobBySessionId(sessionId: string): PrintJobDto | null {
  const row = db.prepare(`
    SELECT p.*, s.public_token, f.filename
    FROM print_jobs p
    JOIN sessions s ON s.id = p.session_id
    LEFT JOIN files f ON f.id = p.file_id
    WHERE p.session_id = ? AND p.status != 'cancelled'
    ORDER BY p.created_at DESC
    LIMIT 1
  `).get(sessionId) as PrintJobRow | undefined;

  return row ? mapRowToDto(row) : null;
}

export function getPrintJobById(jobId: string): PrintJobDto | null {
  const row = db.prepare(`
    SELECT p.*, s.public_token, f.filename
    FROM print_jobs p
    JOIN sessions s ON s.id = p.session_id
    LEFT JOIN files f ON f.id = p.file_id
    WHERE p.id = ?
    LIMIT 1
  `).get(jobId) as PrintJobRow | undefined;

  return row ? mapRowToDto(row) : null;
}

const createPrintJob = db.transaction((sessionId: string): PrintJobDto => {
  const existing = getPrintJobBySessionId(sessionId);
  if (existing) {
    return existing;
  }

  // Find final file (or preview) for this session
  const fileRows = db.prepare(`
    SELECT id FROM files
    WHERE session_id = ? AND type IN ('final', 'preview')
    ORDER BY type = 'final' DESC, created_at DESC
  `).all(sessionId) as { id: string }[];

  const file = fileRows.map(row => findFile(row.id)).find(row => {
    if (!row?.local_path) return false;
    try { return statSync(resolveAssetPath(row)).isFile(); } catch { return false; }
  });
  if (!file) throw new HttpError(409, 'FINAL_MISSING', 'No printable photo is available.');
  const id = `PJ-${randomBytes(8).toString('hex').toUpperCase()}`;
  const stamp = now();

  db.prepare(`
    INSERT INTO print_jobs (id, session_id, file_id, queue_number, status, created_at)
    VALUES (?, ?, ?, 0, 'pending_scan', ?)
  `).run(id, sessionId, file.id, stamp);

  const created = getPrintJobById(id);
  if (!created) throw new Error('Could not create print job');

  return created;
});

export function requestPrintJob(sessionId: string): PrintJobDto {
  const created = createPrintJob.immediate(sessionId);
  notifyPrintSubscribers(sessionId);
  return created;
}

const scanJob = db.transaction((jobIdOrToken: string): PrintJobDto => {
  let existing = getPrintJobById(jobIdOrToken);
  if (!existing) {
    const sessionRow = db.prepare(`SELECT id FROM sessions WHERE public_token = ? OR id = ?`).get(jobIdOrToken, jobIdOrToken) as { id: string } | undefined;
    if (sessionRow) {
      existing = createPrintJob(sessionRow.id);
    }
  }
  if (!existing) {
    throw new HttpError(404, 'PRINT_JOB_NOT_FOUND', 'ไม่พบข้อมูลการขอรับรูปภาพนี้');
  }

  const jobId = existing.id;

  let queueNumber = existing.queueNumber;
  if (!queueNumber || queueNumber === 0) {
    // Generate next sequential queue number
    const maxRow = db.prepare(`
      SELECT MAX(queue_number) AS max_num
      FROM print_jobs
    `).get() as { max_num: number | null };

    queueNumber = (maxRow?.max_num ?? 0) + 1;
  }

  const stamp = now();
  db.prepare(`
    UPDATE print_jobs
    SET status = 'queued',
        queue_number = ?,
        completed_at = NULL,
        scanned_at = COALESCE(scanned_at, ?)
    WHERE id = ?
  `).run(queueNumber, stamp, jobId);

  const updated = getPrintJobById(jobId);
  if (!updated) throw new Error('Could not update print job');

  return updated;
});

export function scanPrintJob(jobIdOrToken: string): PrintJobDto {
  const updated = scanJob.immediate(jobIdOrToken);
  notifyPrintSubscribers(updated.sessionId);
  return updated;
}

export function updatePrintJobStatus(jobId: string, status: PrintJobStatus): PrintJobDto {
  const existing = getPrintJobById(jobId);
  if (!existing) {
    throw new HttpError(404, 'PRINT_JOB_NOT_FOUND', 'ไม่พบข้อมูลงานพิมพ์');
  }

  const stamp = now();
  // Moving a job out of `completed` (e.g. requeue) clears the completion mark;
  // keeping the old timestamp made re-queued jobs look finished forever.
  const completedAt = status === 'completed' ? stamp : null;

  db.prepare(`
    UPDATE print_jobs
    SET status = ?,
        completed_at = ?
    WHERE id = ?
  `).run(status, completedAt, jobId);

  const updated = getPrintJobById(jobId);
  if (!updated) throw new Error('Could not update print job');

  notifyPrintSubscribers(updated.sessionId);
  return updated;
}

export function deletePrintJob(jobId: string): boolean {
  const existing = getPrintJobById(jobId);
  if (!existing) return false;

  db.prepare('DELETE FROM print_jobs WHERE id = ?').run(jobId);
  notifyPrintSubscribers(existing.sessionId);
  return true;
}

export function getPrintQueue(statusFilter?: string): {
  jobs: PrintJobDto[];
  counts: { total: number; pendingScan: number; queued: number; completed: number };
} {
  const countsRow = db.prepare(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN status = 'pending_scan' THEN 1 ELSE 0 END) AS pendingScan,
      SUM(CASE WHEN status IN ('queued', 'printing') THEN 1 ELSE 0 END) AS queued,
      SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed
    FROM print_jobs
    WHERE status != 'cancelled'
  `).get() as { total: number; pendingScan: number; queued: number; completed: number };

  let query = `
    SELECT p.*, s.public_token, f.filename
    FROM print_jobs p
    JOIN sessions s ON s.id = p.session_id
    LEFT JOIN files f ON f.id = p.file_id
    WHERE p.status != 'cancelled'
  `;
  const params: unknown[] = [];

  if (statusFilter && statusFilter !== 'all') {
    if (statusFilter === 'active') {
      query += ` AND p.status IN ('queued', 'printing')`;
    } else {
      query += ` AND p.status = ?`;
      params.push(statusFilter);
    }
  }

  // Sort: queued/printing by queue_number, then pending by created_at, then completed
  query += `
    ORDER BY
      CASE
        WHEN p.status IN ('queued', 'printing') THEN 1
        WHEN p.status = 'pending_scan' THEN 2
        WHEN p.status = 'completed' THEN 3
        ELSE 4
      END ASC,
      CASE WHEN p.status IN ('queued', 'printing') THEN p.queue_number END ASC,
      p.created_at DESC
    LIMIT 200
  `;

  const rows = db.prepare(query).all(...params) as PrintJobRow[];
  const jobs = rows.map(mapRowToDto);

  return {
    jobs,
    counts: {
      total: countsRow.total || 0,
      pendingScan: countsRow.pendingScan || 0,
      queued: countsRow.queued || 0,
      completed: countsRow.completed || 0
    }
  };
}
