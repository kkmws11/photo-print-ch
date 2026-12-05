import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './app.js';
import { config } from './config.js';

const tinyPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);
const frameImage = `data:image/png;base64,${tinyPng.toString('base64')}`;
const cells = [
  { x: 0.05, y: 0.02, width: 0.9, height: 0.2278 },
  { x: 0.05, y: 0.265, width: 0.9, height: 0.2278 },
  { x: 0.05, y: 0.51, width: 0.9, height: 0.2278 },
  { x: 0.05, y: 0.755, width: 0.9, height: 0.2278 }
];

describe('Admin frame studio', () => {
  const app = createApp();
  const admin = { 'x-local-admin-key': `v1.${config.LOCAL_ADMIN_KEY}` };

  it('rejects creating a frame without the operator key', async () => {
    const res = await request(app).post('/api/admin/frames').send({ name: 'x', cells, image: frameImage });
    expect(res.status).toBe(401);
  });

  it('creates, lists, serves, toggles and deletes a frame', async () => {
    const created = await request(app)
      .post('/api/admin/frames')
      .set(admin)
      .send({ name: 'ทดสอบกรอบ', cells, image: frameImage });
    expect(created.status).toBe(201);
    const id = created.body.frame.id;
    expect(created.body.frame.fileUrl).toContain(id);
    expect(created.body.frame.cells).toHaveLength(4);

    const list = await request(app).get('/api/admin/frames').set(admin);
    expect(list.body.frames.some((frame: { id: string }) => frame.id === id)).toBe(true);

    // Guests see the enabled frame in the public catalogue.
    const guestList = await request(app).get('/api/public/frames');
    expect(guestList.body.frames.some((frame: { id: string }) => frame.id === id)).toBe(true);

    // The artwork bytes are served for the live preview and the guest strip.
    const file = await request(app).get(`/api/frames/${id}/file.png`);
    expect(file.status).toBe(200);
    expect(file.headers['content-type']).toContain('image/png');

    // Disabling hides the frame from guests but not from the admin.
    const toggled = await request(app)
      .patch(`/api/admin/frames/${id}`)
      .set(admin)
      .send({ enabled: false });
    expect(toggled.status).toBe(200);
    const guestListAfter = await request(app).get('/api/public/frames');
    expect(guestListAfter.body.frames.some((frame: { id: string }) => frame.id === id)).toBe(false);
    const adminListAfter = await request(app).get('/api/admin/frames').set(admin);
    expect(adminListAfter.body.frames.some((frame: { id: string }) => frame.id === id)).toBe(true);

    // The operator can nudge a slot's geometry.
    const moved = [{ ...cells[0], y: 0.1 }, cells[1], cells[2], cells[3]];
    const patched = await request(app)
      .patch(`/api/admin/frames/${id}`)
      .set(admin)
      .send({ cells: moved });
    expect(patched.status).toBe(200);
    expect(patched.body.frame.cells[0].y).toBeCloseTo(0.1);

    const deleted = await request(app).delete(`/api/admin/frames/${id}`).set(admin);
    expect(deleted.status).toBe(200);
    const gone = await request(app).get(`/api/frames/${id}/file.png`);
    expect(gone.status).toBe(404);
  });

  it('rejects overflowing cells', async () => {
    const overflow = [cells[0], cells[1], cells[2], { x: 0.9, y: 0.9, width: 0.5, height: 0.5 }];
    const res = await request(app)
      .post('/api/admin/frames')
      .set(admin)
      .send({ name: 'bad', cells: overflow, image: frameImage });
    expect(res.status).toBe(400);
  });

  it('rejects a non-PNG image payload', async () => {
    const res = await request(app)
      .post('/api/admin/frames')
      .set(admin)
      .send({ name: 'bad', cells, image: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==' });
    expect(res.status).toBe(400);
  });
});
