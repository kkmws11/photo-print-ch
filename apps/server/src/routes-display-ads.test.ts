import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './app.js';
import { config } from './config.js';
import { db, getBoothConfig } from './db.js';

const tinyPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);
const adImage = `data:image/png;base64,${tinyPng.toString('base64')}`;

describe('Idle display ad images', () => {
  const app = createApp();
  const admin = { 'x-local-admin-key': `v1.${config.LOCAL_ADMIN_KEY}` };

  it('rejects uploading without the operator key', async () => {
    const res = await request(app).post('/api/admin/display-ads').send({ image: adImage });
    expect(res.status).toBe(401);
  });

  it('uploads, serves and deletes an ad image', async () => {
    const uploaded = await request(app).post('/api/admin/display-ads').set(admin).send({ image: adImage });
    expect(uploaded.status).toBe(201);
    const url = uploaded.body.url as string;
    expect(url).toMatch(/^\/api\/display-ads\/[a-f0-9-]{36}\.png$/);

    const served = await request(app).get(url);
    expect(served.status).toBe(200);
    expect(served.headers['content-type']).toContain('image/png');
    expect(Buffer.compare(served.body as Buffer, tinyPng)).toBe(0);

    const deleted = await request(app).delete(`/api/admin/display-ads/${url.split('/').pop()}`).set(admin);
    expect(deleted.status).toBe(200);
    const gone = await request(app).get(url);
    expect(gone.status).toBe(404);
  });

  it('rejects malformed payloads and filenames', async () => {
    const badUpload = await request(app)
      .post('/api/admin/display-ads')
      .set(admin)
      .send({ image: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' });
    expect(badUpload.status).toBe(400);

    const traversal = await request(app).get('/api/display-ads/..%2Fconfig.json');
    expect(traversal.status).toBe(404);
  });

  it('saves displayAds in settings and returns them from /api/config', async () => {
    const previous = db
      .prepare("SELECT value_json FROM settings WHERE key='displayAds'")
      .get() as { value_json: string } | undefined;
    try {
      const uploaded = await request(app).post('/api/admin/display-ads').set(admin).send({ image: adImage });
      const url = uploaded.body.url as string;
      const current = getBoothConfig();
      const save = await request(app).put('/api/settings').set(admin).send({ ...current, displayAds: [url] });
      expect(save.status).toBe(200);
      expect(save.body.displayAds).toEqual([url]);

      const read = await request(app).get('/api/config');
      expect(read.status).toBe(200);
      expect(read.body.displayAds).toEqual([url]);

      const bad = await request(app).put('/api/settings').set(admin).send({ ...current, displayAds: ['https://evil.example/ad.png'] });
      expect(bad.status).toBe(400);
    } finally {
      if (previous) {
        db.prepare('UPDATE settings SET value_json=?, updated_at=? WHERE key=?')
          .run(previous.value_json, new Date().toISOString(), 'displayAds');
      } else {
        db.prepare("DELETE FROM settings WHERE key='displayAds'").run();
      }
    }
  });

  it('saves the ad rotation interval and rejects out-of-range values', async () => {
    const previousInterval = db
      .prepare("SELECT value_json FROM settings WHERE key='displayAdInterval'")
      .get() as { value_json: string } | undefined;
    try {
      const current = getBoothConfig();
      const save = await request(app).put('/api/settings').set(admin).send({ ...current, displayAdInterval: 12 });
      expect(save.status).toBe(200);
      expect(save.body.displayAdInterval).toBe(12);

      const read = await request(app).get('/api/config');
      expect(read.status).toBe(200);
      expect(read.body.displayAdInterval).toBe(12);

      const tooFast = await request(app).put('/api/settings').set(admin).send({ ...current, displayAdInterval: 0 });
      expect(tooFast.status).toBe(400);
      const tooSlow = await request(app).put('/api/settings').set(admin).send({ ...current, displayAdInterval: 121 });
      expect(tooSlow.status).toBe(400);
    } finally {
      if (previousInterval) {
        db.prepare('UPDATE settings SET value_json=?, updated_at=? WHERE key=?')
          .run(previousInterval.value_json, new Date().toISOString(), 'displayAdInterval');
      } else {
        db.prepare("DELETE FROM settings WHERE key='displayAdInterval'").run();
      }
    }
  });
});
