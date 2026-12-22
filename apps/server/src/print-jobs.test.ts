import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './app.js';
import { config } from './config.js';
import { db } from './db.js';
import { createSession, markSessionCompleted } from './sessions.js';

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

describe('Print Queue System', () => {
  const app = createApp();
  const adminHeaders = { 'x-local-admin-key': `v1.${config.LOCAL_ADMIN_KEY}` };

  beforeEach(() => {
    db.prepare("INSERT INTO settings (key, value_json, updated_at) VALUES ('printEnabled', 'true', datetime('now')) ON CONFLICT(key) DO UPDATE SET value_json='true'").run();
  });

  it('handles the entire guest request -> staff scan -> completion flow', async () => {
    // 1. Create a session
    const session = createSession({
      layoutId: 'strip-3',
      layout: sampleLayout,
      photoCount: 3,
      countdown: 7,
      backgroundColor: '#ffffff',
      lightingColor: '#ffffff',
      mirror: true
    });

    // Upload a final file
    const jpeg = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
      ...new Array(64).fill(0x20)
    ]);
    const fileRes = await request(app)
      .post(`/api/session/${session.id}/files/final/0`)
      .set('x-session-token', session.sessionToken)
      .set('content-type', 'image/jpeg')
      .send(jpeg);
    expect(fileRes.status).toBe(201);
    markSessionCompleted(session.id);

    // 2. User requests print on download page
    const reqRes = await request(app)
      .post(`/api/public/${session.publicToken}/print-request`)
      .send();
    expect(reqRes.status).toBe(200);
    expect(reqRes.body.printJob).toBeTruthy();
    expect(reqRes.body.printJob.status).toBe('pending_scan');
    expect(reqRes.body.staffScanUrl).toContain(reqRes.body.printJob.id);

    const jobId = reqRes.body.printJob.id;

    // 3. Check public status
    const statusRes1 = await request(app)
      .get(`/api/public/${session.publicToken}/print-status`);
    expect(statusRes1.status).toBe(200);
    expect(statusRes1.body.printJob.status).toBe('pending_scan');

    // 4. Staff checks queue (unauthenticated should fail 401)
    const queueAnon = await request(app).get('/api/staff/print-queue');
    expect(queueAnon.status).toBe(401);

    // Staff checks queue with auth
    const queueRes = await request(app)
      .get('/api/staff/print-queue')
      .set(adminHeaders);
    expect(queueRes.status).toBe(200);
    expect(queueRes.body.jobs.some((j: { id: string }) => j.id === jobId)).toBe(true);

    // 5. Staff scans QR code
    const scanRes = await request(app)
      .post(`/api/staff/print-queue/${jobId}/scan`)
      .set(adminHeaders);
    expect(scanRes.status).toBe(200);
    expect(scanRes.body.status).toBe('queued');
    expect(scanRes.body.queueNumber).toBeGreaterThan(0);
    expect(scanRes.body.scannedAt).toBeTruthy();

    const queueNumber = scanRes.body.queueNumber;

    // 6. User page checks status (now queued with assigned queue number!)
    const statusRes2 = await request(app)
      .get(`/api/public/${session.publicToken}/print-status`);
    expect(statusRes2.status).toBe(200);
    expect(statusRes2.body.printJob.status).toBe('queued');
    expect(statusRes2.body.printJob.queueNumber).toBe(queueNumber);

    // 7. Staff marks completed
    const completeRes = await request(app)
      .post(`/api/staff/print-queue/${jobId}/complete`)
      .set(adminHeaders);
    expect(completeRes.status).toBe(200);
    expect(completeRes.body.status).toBe('completed');
    expect(completeRes.body.completedAt).toBeTruthy();

    // 8. User page checks status (now completed!)
    const statusRes3 = await request(app)
      .get(`/api/public/${session.publicToken}/print-status`);
    expect(statusRes3.status).toBe(200);
    expect(statusRes3.body.printJob.status).toBe('completed');
  });

  it('allows admin to toggle print system on and off', async () => {
    // 1. Admin turns print off
    const toggleOff = await request(app)
      .post('/api/staff/toggle-print')
      .set(adminHeaders)
      .send({ enabled: false });
    expect(toggleOff.status).toBe(200);
    expect(toggleOff.body.printEnabled).toBe(false);

    // 2. Guest requests print -> should be rejected with 403 PRINT_DISABLED
    const session = createSession({
      layoutId: 'strip-3',
      layout: sampleLayout,
      photoCount: 3,
      countdown: 7,
      backgroundColor: '#ffffff',
      lightingColor: '#ffffff',
      mirror: true
    });
    markSessionCompleted(session.id);

    const failRes = await request(app)
      .post(`/api/public/${session.publicToken}/print-request`)
      .send();
    expect(failRes.status).toBe(403);
    expect(failRes.body.error.code).toBe('PRINT_DISABLED');

    // 3. Guest checks status -> returns printEnabled: false
    const statusRes = await request(app)
      .get(`/api/public/${session.publicToken}/print-status`);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.printEnabled).toBe(false);

    // 4. Admin turns print back on
    const toggleOn = await request(app)
      .post('/api/staff/toggle-print')
      .set(adminHeaders)
      .send({ enabled: true });
    expect(toggleOn.status).toBe(200);
    expect(toggleOn.body.printEnabled).toBe(true);

    // 5. A session without a printable photo cannot enter the queue.
    const missingRes = await request(app).post(`/api/public/${session.publicToken}/print-request`);
    expect(missingRes.status).toBe(409);
    expect(missingRes.body.error.code).toBe('FINAL_MISSING');

    // Upload a printable photo before completing the session.
    db.prepare("UPDATE sessions SET status='created' WHERE id=?").run(session.id);
    const upload = await request(app).post(`/api/session/${session.id}/files/final/0`).set('x-session-token', session.sessionToken).set('content-type','image/jpeg').send(Buffer.from([0xff,0xd8,0xff,0xe0,...new Array(64).fill(0x20)]));
    expect(upload.status).toBe(201);
    markSessionCompleted(session.id);
    // 6. Guest requests print now -> succeeds
    const succeedRes = await request(app)
      .post(`/api/public/${session.publicToken}/print-request`)
      .send();
    expect(succeedRes.status).toBe(200);
    expect(succeedRes.body.printJob.status).toBe('pending_scan');
  });
});
