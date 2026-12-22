import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { readdir, stat } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { createApp } from './app.js';
import { config } from './config.js';
import { db, getBoothConfig } from './db.js';
import { createSession, markSessionCompleted } from './sessions.js';
import { resolveAssetPath } from './storage.js';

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

describe('Admin stats - reset', () => {
  const app = createApp();
  const headers = { 'x-local-admin-key': `v1.${config.LOCAL_ADMIN_KEY}` };

  it('rejects a reset without the operator key', async () => {
    const res = await request(app).post('/api/stats/reset');
    expect(res.status).toBe(401);
  });

  it('counts photos from stored files, not the planned photo_count', async () => {
    const initialOriginals = (db.prepare("SELECT COUNT(*) AS count FROM files WHERE type='original'").get() as { count: number }).count;
    db.prepare("UPDATE stats_counters SET originals = ? WHERE id = 1").run(initialOriginals);

    const session = createSession({
      layoutId: 'strip-3',
      layout: sampleLayout,
      photoCount: 3,
      countdown: 7,
      backgroundColor: '#ffffff',
      lightingColor: '#ffffff',
      mirror: true
    });
    const jpeg = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
      ...new Array(64).fill(0x20)
    ]);
    // The session plans 3 photos but only one original ever reaches disk.
    await request(app)
      .post(`/api/session/${session.id}/files/original/0`)
      .set('x-session-token', session.sessionToken)
      .set('content-type', 'image/jpeg')
      .send(jpeg);

    const res = await request(app).get('/api/stats').set(headers);
    expect(res.status).toBe(200);
    // The booth database is shared across tests, so compare against the global
    // number of originals actually on disk.
    const originals = db
      .prepare("SELECT COUNT(*) AS count FROM files WHERE type='original'")
      .get() as { count: number };
    const planned = db
      .prepare('SELECT COALESCE(SUM(photo_count),0) AS count FROM sessions')
      .get() as { count: number };
    expect(res.body.allTime.photos).toBe(originals.count);
    // Regression: the counter used to sum the *planned* photo_count, so aborted
    // sessions and retakes inflated it well above the photos really taken.
    expect(res.body.allTime.photos).not.toBe(planned.count);
  });

  it('resets the counters without deleting any photo or session', async () => {
    const before = await request(app).get('/api/stats').set(headers);
    const sessionsBefore = (db.prepare('SELECT COUNT(*) AS count FROM sessions').get() as { count: number }).count;
    const filesBefore = (db.prepare('SELECT COUNT(*) AS count FROM files').get() as { count: number }).count;
    // Save the operator's real baseline: this suite shares the dev database, and
    // a reset must never silently change what the booth reports to the operator.
    const savedBaseline = (db.prepare('SELECT reset_at FROM stats_baseline WHERE id=1').get() as
      | { reset_at: string }
      | undefined)?.reset_at;

    try {
      const reset = await request(app).post('/api/stats/reset').set(headers);
      expect(reset.status).toBe(200);
      expect(reset.body.resetAt).toBeTruthy();

      const after = await request(app).get('/api/stats').set(headers);
      // Counters restart...
      expect(after.body.total.sessions).toBe(0);
      expect(after.body.total.photos).toBe(0);
      // ...but the all-time totals and the rows themselves are untouched.
      expect(after.body.allTime.photos).toBe(before.body.allTime.photos);
      expect((db.prepare('SELECT COUNT(*) AS count FROM sessions').get() as { count: number }).count).toBe(sessionsBefore);
      expect((db.prepare('SELECT COUNT(*) AS count FROM files').get() as { count: number }).count).toBe(filesBefore);
    } finally {
      if (savedBaseline) {
        db.prepare('UPDATE stats_baseline SET reset_at=? WHERE id=1').run(savedBaseline);
      }
    }
  });
});

describe('Local Routes - BUG-02 completed session lock', () => {
  const app = createApp();

  it('creates session and returns parsed layout', () => {
    const session = createSession({
      layoutId: sampleLayout.id,
      layout: sampleLayout,
      photoCount: sampleLayout.photoCount,
      countdown: 7,
      backgroundColor: '#ffffff',
      lightingColor: '#ffffff',
      mirror: true
    });

    expect(session.layoutId).toBe('strip-3');
    expect(session.layout?.name).toBe('3 Shots Strip');
  });

  it('rejects file upload with 409 when session is completed', async () => {
    const session = createSession({
      layoutId: sampleLayout.id,
      layout: sampleLayout,
      photoCount: sampleLayout.photoCount,
      countdown: 7,
      backgroundColor: '#ffffff',
      lightingColor: '#ffffff',
      mirror: true
    });

    markSessionCompleted(session.id);

    const dummyJpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

    const res = await request(app)
      .post(`/api/session/${session.id}/files/original/0`)
      .set('x-session-token', session.sessionToken)
      .set('content-type', 'image/jpeg')
      .send(dummyJpg);

    expect(res.status).toBe(409);
    expect(res.body.error?.code).toBe('SESSION_LOCKED');
  });

  // The booth no longer decorates a photo, so an edit carries at most a
  // little bookkeeping. The API is reachable by any local client, so the
  // payload itself has to carry a size limit.
  it('rejects an oversized edit', async () => {
    const session = createSession({
      layoutId: sampleLayout.id,
      layout: sampleLayout,
      photoCount: sampleLayout.photoCount,
      countdown: 7,
      backgroundColor: '#ffffff',
      lightingColor: '#ffffff',
      mirror: true
    });

    const rejected = await request(app)
      .patch(`/api/session/${session.id}`)
      .set('x-session-token', session.sessionToken)
      .send({ editJson: { padding: 'x'.repeat(120_000) } });
    expect(rejected.status).toBe(413);
    expect(rejected.body.error?.code).toBe('EDIT_TOO_LARGE');

    // The rejected patch must not be stored, or the saved photo would be
    // rendered from a payload the booth never accepted.
    const stored = db
      .prepare('SELECT edit_json FROM sessions WHERE id=?')
      .get(session.id) as { edit_json: string } | undefined;
    expect(JSON.parse(stored!.edit_json).padding).toBeUndefined();
  });

  it('rejects patch with 409 when session is completed', async () => {
    const session = createSession({
      layoutId: sampleLayout.id,
      layout: sampleLayout,
      photoCount: sampleLayout.photoCount,
      countdown: 7,
      backgroundColor: '#ffffff',
      lightingColor: '#ffffff',
      mirror: true
    });

    markSessionCompleted(session.id);

    const res = await request(app)
      .patch(`/api/session/${session.id}`)
      .set('x-session-token', session.sessionToken)
      .send({ countdown: 10 });

    expect(res.status).toBe(409);
    expect(res.body.error?.code).toBe('SESSION_LOCKED');
  });

  // Regression: safeAssetPath() compared paths with a hardcoded POSIX '/', so on
  // Windows every legitimate upload was rejected with 400 INVALID_PATH
  // ("Asset path is invalid."). This exercises the full upload route.
  it('accepts a valid photo upload and stores it on disk', async () => {
    const session = createSession({
      layoutId: sampleLayout.id,
      layout: sampleLayout,
      photoCount: sampleLayout.photoCount,
      countdown: 7,
      backgroundColor: '#ffffff',
      lightingColor: '#ffffff',
      mirror: true
    });

    const jpeg = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
      ...new Array(64).fill(0x20)
    ]);

    const res = await request(app)
      .post(`/api/session/${session.id}/files/original/0`)
      .set('x-session-token', session.sessionToken)
      .set('content-type', 'image/jpeg')
      .send(jpeg);

    expect(res.status).toBe(201);
    expect(res.body.error).toBeUndefined();

    const row = db
      .prepare(`SELECT f.local_path,f.filename,f.type,f.session_id,s.event_id
        FROM files f JOIN sessions s ON s.id=f.session_id
        WHERE f.session_id=? AND f.type='original'`)
      .get(session.id) as
      | { local_path: string; filename: string; type: 'original'; session_id: string; event_id: string }
      | undefined;

    expect(row?.local_path).toBeTruthy();
    // Stored relative to DATA_DIR/sessions: an absolute path would break every
    // photo the moment the booth is moved to another machine or disk.
    expect(isAbsolute(row!.local_path)).toBe(false);
    await expect(stat(resolveAssetPath(row!))).resolves.toBeTruthy();
  });

  it('keeps the completed timestamp on retry and validates stored files', async () => {
    const session = createSession({
      layoutId: sampleLayout.id, layout: sampleLayout, photoCount: 1,
      countdown: 7, backgroundColor: '#ffffff', lightingColor: '#ffffff', mirror: true
    });
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...new Array(64).fill(0x20)]);
    const upload = (type: string) => request(app)
      .post(`/api/session/${session.id}/files/${type}/0`)
      .set('x-session-token', session.sessionToken)
      .set('content-type', 'image/png').send(jpeg);
    expect((await upload('original')).status).toBe(201);
    expect((await upload('final')).status).toBe(201);
    const complete = () => request(app).post(`/api/session/${session.id}/complete`)
      .set('x-session-token', session.sessionToken);
    const first = await complete();
    expect(first.status).toBe(202);
    expect(first.body.files.every((file: { filename: string }) => file.filename.endsWith('.jpg'))).toBe(true);
    const second = await complete();
    expect(second.status).toBe(202);
    expect(second.body.completedAt).toBe(first.body.completedAt);
  });

  it('serves a shared photo inline for long-press save and as an attachment on explicit download', async () => {
    const session = createSession({
      layoutId: sampleLayout.id,
      layout: sampleLayout,
      photoCount: sampleLayout.photoCount,
      countdown: 7,
      backgroundColor: '#ffffff',
      lightingColor: '#ffffff',
      mirror: true
    });
    const jpeg = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
      ...new Array(64).fill(0x20)
    ]);
    await request(app)
      .post(`/api/session/${session.id}/files/original/0`)
      .set('x-session-token', session.sessionToken)
      .set('content-type', 'image/jpeg')
      .send(jpeg);

    const file = db
      .prepare("SELECT id FROM files WHERE session_id=? AND type='original'")
      .get(session.id) as { id: string } | undefined;
    expect(file?.id).toBeTruthy();

    const inline = await request(app).get(`/api/public/${session.publicToken}/file/${file!.id}`);
    expect(inline.status).toBe(200);
    expect(inline.headers['content-disposition']).toMatch(/^inline;/);
    expect(inline.headers['content-type']).toContain('image/jpeg');
    expect(inline.headers['cache-control']).toBe('no-store');

    const attachment = await request(app).get(`/api/public/${session.publicToken}/file/${file!.id}?download=1`);
    expect(attachment.status).toBe(200);
    expect(attachment.headers['content-disposition']).toMatch(/^attachment;/);
  });

  // Regression: a failed upload used to leave its .part file in data/tmp forever
  // because receiveValidatedAsset() only cleaned up on its own error path.
  it('leaves no temp file behind when an upload is rejected', async () => {
    const session = createSession({
      layoutId: sampleLayout.id,
      layout: sampleLayout,
      photoCount: sampleLayout.photoCount,
      countdown: 7,
      backgroundColor: '#ffffff',
      lightingColor: '#ffffff',
      mirror: true
    });

    const before = (await readdir(config.tempStorageRoot)).length;
    // Not an image: rejected after the body has already been streamed to disk.
    const res = await request(app)
      .post(`/api/session/${session.id}/files/original/1`)
      .set('x-session-token', session.sessionToken)
      .set('content-type', 'image/jpeg')
      .send(Buffer.from('this is definitely not a jpeg'));

    expect(res.status).toBe(415);
    expect(res.body.error?.code).toBe('INVALID_FILE_CONTENT');
    expect((await readdir(config.tempStorageRoot)).length).toBe(before);
  });

  // Regression: a session whose stored photos vanished must not be completable,
  // and the share link must come from PUBLIC_BASE_URL rather than the Host header.
  it('ignores a forged Host header when building the share URL', async () => {
    const session = createSession({
      layoutId: sampleLayout.id,
      layout: sampleLayout,
      photoCount: sampleLayout.photoCount,
      countdown: 7,
      backgroundColor: '#ffffff',
      lightingColor: '#ffffff',
      mirror: true
    });

    const res = await request(app)
      .get(`/api/session/${session.id}`)
      .set('x-session-token', session.sessionToken)
      .set('Host', 'evil.attacker.example');

    expect(res.status).toBe(200);
    expect(res.body.publicUrl).toBe(`${config.publicShareUrl}/p/${session.publicToken}`);
    expect(res.body.publicUrl).not.toContain('evil.attacker.example');
  });
});

describe('Custom booth logo', () => {
  const app = createApp();
  const headers = { 'x-local-admin-key': `v1.${config.LOCAL_ADMIN_KEY}` };
  const tinyPng = 'data:image/png;base64,iVBORw0KGgo=';
  const tinyPng2 = 'data:image/png;base64,iVBORw0KGOA==';
  const tinyPng3 = 'data:image/png;base64,iVBORw0KGOw=';
  const tinyPng4 = 'data:image/png;base64,iVBORw0KGOx=';

  const withBrandingRestored = async (run: () => Promise<void>) => {
    const previous = db
      .prepare("SELECT value_json FROM settings WHERE key='branding'")
      .get() as { value_json: string } | undefined;
    try {
      await run();
    } finally {
      if (previous) {
        db.prepare('UPDATE settings SET value_json=?, updated_at=? WHERE key=?')
          .run(previous.value_json, new Date().toISOString(), 'branding');
      } else {
        db.prepare("DELETE FROM settings WHERE key='branding'").run();
      }
    }
  };

  it('normalises a legacy single logoUrl into logoUrls on save', async () => {
    await withBrandingRestored(async () => {
      const current = getBoothConfig();
      const payload = { ...current, branding: { logoUrl: tinyPng } };
      const save = await request(app).put('/api/settings').set(headers).send(payload);
      expect(save.status).toBe(200);
      expect(save.body.branding?.logoUrls).toEqual([tinyPng]);
      expect(save.body.branding?.logoUrl).toBeUndefined();

      const read = await request(app).get('/api/config');
      expect(read.status).toBe(200);
      expect(read.body.branding?.logoUrls).toEqual([tinyPng]);
    });
  });

  it('normalises a legacy logoUrl on read, without rewriting the row', async () => {
    await withBrandingRestored(async () => {
      // Simulate a settings row written before multi-logo existed.
      db.prepare("INSERT INTO settings (key, value_json, updated_at) VALUES ('branding', ?, ?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json")
        .run(JSON.stringify({ logoUrl: tinyPng }), new Date().toISOString());
      const read = await request(app).get('/api/config');
      expect(read.body.branding?.logoUrls).toEqual([tinyPng]);
    });
  });

  it('saves up to three logos and keeps their order', async () => {
    await withBrandingRestored(async () => {
      const current = getBoothConfig();
      const payload = { ...current, branding: { logoUrls: [tinyPng, tinyPng2, tinyPng3] } };
      const save = await request(app).put('/api/settings').set(headers).send(payload);
      expect(save.status).toBe(200);
      expect(save.body.branding?.logoUrls).toEqual([tinyPng, tinyPng2, tinyPng3]);

      const read = await request(app).get('/api/settings').set(headers);
      expect(read.body.branding?.logoUrls).toEqual([tinyPng, tinyPng2, tinyPng3]);
    });
  });

  it('rejects more than three logos', async () => {
    await withBrandingRestored(async () => {
      const current = getBoothConfig();
      const payload = { ...current, branding: { logoUrls: [tinyPng, tinyPng2, tinyPng3, tinyPng4] } };
      const save = await request(app).put('/api/settings').set(headers).send(payload);
      expect(save.status).toBe(400);
      expect(save.body.error?.code).toBe('VALIDATION_ERROR');
    });
  });

  it('clears all logos with an empty logoUrls array', async () => {
    await withBrandingRestored(async () => {
      const current = getBoothConfig();
      const withLogos = await request(app).put('/api/settings').set(headers).send({ ...current, branding: { logoUrls: [tinyPng, tinyPng2] } });
      expect(withLogos.status).toBe(200);
      const cleared = await request(app).put('/api/settings').set(headers).send({ ...current, branding: { logoUrls: [] } });
      expect(cleared.status).toBe(200);
      expect(cleared.body.branding?.logoUrls).toEqual([]);

      const read = await request(app).get('/api/config');
      expect(read.body.branding?.logoUrls).toEqual([]);
    });
  });
});
