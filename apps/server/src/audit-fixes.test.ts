import { describe, expect, it } from 'vitest';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { createApp } from './app.js';
import { db } from './db.js';
import { createSession, markSessionCompleted } from './sessions.js';
import { runCleanupOnce } from './cleanup.js';
import { rateLimit } from './rate-limit.js';
import { now } from './util.js';

const sampleLayout = {
  id: 'strip-3',
  name: '3 Shots Strip',
  photoCount: 3,
  orientation: 'portrait' as const,
  width: 600,
  height: 1800,
  padding: 20,
  gap: 20,
  border: 0,
  cells: [
    { x: 0.1, y: 0.1, width: 0.8, height: 0.25 },
    { x: 0.1, y: 0.4, width: 0.8, height: 0.25 },
    { x: 0.1, y: 0.7, width: 0.8, height: 0.25 }
  ]
};

const backdateSession = (id: string, hours: number) => {
  const stamp = new Date(Date.now() - hours * 3_600_000).toISOString();
  db.prepare('UPDATE sessions SET updated_at=?, completed_at=? WHERE id=?').run(stamp, stamp, id);
};

const countSession = (id: string) =>
  (db.prepare('SELECT COUNT(*) AS c FROM sessions WHERE id=?').get(id) as { c: number }).c;

describe('Retention cleanup keeps pending print jobs', () => {
  it('does not delete a completed session whose print job is still pending', async () => {
    const session = createSession({
      layoutId: 'strip-3', layout: sampleLayout, photoCount: 3, countdown: 7,
      backgroundColor: '#ffffff', lightingColor: '#ffffff', mirror: true
    });
    markSessionCompleted(session.id);
    backdateSession(session.id, 48);
    db.prepare("INSERT INTO print_jobs (id, session_id, file_id, queue_number, status, created_at) VALUES ('PJ-TESTPEND1', ?, NULL, 0, 'pending_scan', ?)")
      .run(session.id, now());

    await runCleanupOnce();
    expect(countSession(session.id)).toBe(1);

    // Once the job reaches a terminal state, retention applies again.
    db.prepare("UPDATE print_jobs SET status='completed' WHERE id='PJ-TESTPEND1'").run();
    await runCleanupOnce();
    expect(countSession(session.id)).toBe(0);
  });

  it('does not delete a completed session whose print job is queued', async () => {
    const session = createSession({
      layoutId: 'strip-3', layout: sampleLayout, photoCount: 3, countdown: 7,
      backgroundColor: '#ffffff', lightingColor: '#ffffff', mirror: true
    });
    markSessionCompleted(session.id);
    backdateSession(session.id, 48);
    db.prepare("INSERT INTO print_jobs (id, session_id, file_id, queue_number, status, created_at) VALUES ('PJ-TESTQUE1', ?, NULL, 7, 'queued', ?)")
      .run(session.id, now());

    await runCleanupOnce();
    expect(countSession(session.id)).toBe(1);
    db.prepare("UPDATE print_jobs SET status='cancelled' WHERE id='PJ-TESTQUE1'").run();
    await runCleanupOnce();
    expect(countSession(session.id)).toBe(0);
  });

  it('deletes an expired completed session with no print job', async () => {
    const session = createSession({
      layoutId: 'strip-3', layout: sampleLayout, photoCount: 3, countdown: 7,
      backgroundColor: '#ffffff', lightingColor: '#ffffff', mirror: true
    });
    markSessionCompleted(session.id);
    backdateSession(session.id, 48);
    await runCleanupOnce();
    expect(countSession(session.id)).toBe(0);
  });
});

describe('Rate limiting', () => {
  const call = (limiter: ReturnType<typeof rateLimit>) => {
    let captured: unknown = null;
    const req = { ip: '203.0.113.99', socket: { remoteAddress: '203.0.113.99' } } as unknown as Request;
    const res = {} as Response;
    const next = ((error?: unknown) => { captured = error ?? null; }) as NextFunction;
    limiter(req, res, next);
    return captured;
  };

  it('keeps separate budgets per limiter instance', () => {
    const guest = rateLimit(60_000, 2);
    const uploads = rateLimit(10_000, 2);
    // Exhaust the guest limiter…
    expect(call(guest)).toBeNull();
    expect(call(guest)).toBeNull();
    expect((call(guest) as { status: number }).status).toBe(429);
    // …and the upload limiter must be unaffected by that burst.
    expect(call(uploads)).toBeNull();
    expect(call(uploads)).toBeNull();
    expect((call(uploads) as { status: number }).status).toBe(429);
  });
});

describe('Download counter', () => {
  const app = createApp();
  const jpeg = Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    ...new Array(64).fill(0x20)
  ]);

  it('ignores inline views and counts explicit downloads', async () => {
    const session = createSession({
      layoutId: 'strip-3', layout: sampleLayout, photoCount: 3, countdown: 7,
      backgroundColor: '#ffffff', lightingColor: '#ffffff', mirror: true
    });
    const upload = await request(app)
      .post(`/api/session/${session.id}/files/original/0`)
      .set('x-session-token', session.sessionToken)
      .set('content-type', 'image/jpeg')
      .send(jpeg);
    expect(upload.status).toBe(201);
    const file = db.prepare("SELECT id FROM files WHERE session_id=? AND type='original'").get(session.id) as { id: string };
    const before = (db.prepare('SELECT COUNT(*) AS c FROM downloads').get() as { c: number }).c;

    const inline = await request(app).get(`/api/public/${session.publicToken}/file/${file.id}`);
    expect(inline.status).toBe(200);
    expect((db.prepare('SELECT COUNT(*) AS c FROM downloads').get() as { c: number }).c).toBe(before);

    const explicit = await request(app).get(`/api/public/${session.publicToken}/file/${file.id}?download=1`);
    expect(explicit.status).toBe(200);
    expect((db.prepare('SELECT COUNT(*) AS c FROM downloads').get() as { c: number }).c).toBe(before + 1);
  });
});
