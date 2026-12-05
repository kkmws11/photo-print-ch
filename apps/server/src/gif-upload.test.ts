import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './app.js';
import { createSession } from './sessions.js';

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

const singleShotLayout = {
  id: 'single',
  name: 'Single Shot',
  photoCount: 1,
  orientation: 'portrait' as const,
  width: 600,
  height: 800,
  padding: 20,
  gap: 0,
  border: 0,
  cells: [{ x: 0.05, y: 0.05, width: 0.9, height: 0.9 }]
};

/** Classic 1x1 transparent GIF89a. */
const gifBytes = Buffer.from('4749463839610100010080000000000000000021f90401000000002c00000000010001000002024401003b', 'hex');
const jpegBytes = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
  ...new Array(64).fill(0x20)
]);

const bufferParser = (res: NodeJS.ReadableStream, callback: (err: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(chunk));
  res.on('end', () => callback(null, Buffer.concat(chunks)));
  res.on('error', callback);
};

describe('GIF uploads', () => {
  const app = createApp();

  it('accepts a GIF and lists it on the session', async () => {
    const session = createSession({
      layoutId: sampleLayout.id,
      layout: sampleLayout,
      photoCount: sampleLayout.photoCount,
      countdown: 7,
      backgroundColor: '#ffffff',
      lightingColor: '#ffffff',
      mirror: true
    });
    const upload = await request(app)
      .post(`/api/session/${session.id}/files/gif/0`)
      .set('x-session-token', session.sessionToken)
      .set('content-type', 'image/gif')
      .send(gifBytes);
    expect(upload.status).toBe(201);
    expect(upload.body.type).toBe('gif');

    const dto = await request(app).get(`/api/session/${session.id}`).set('x-session-token', session.sessionToken);
    const gif = dto.body.files.find((file: { type: string }) => file.type === 'gif');
    expect(gif).toBeTruthy();
    expect(gif.mimeType).toBe('image/gif');
  });

  it('rejects a non-GIF payload in the gif slot', async () => {
    const session = createSession({
      layoutId: sampleLayout.id,
      layout: sampleLayout,
      photoCount: sampleLayout.photoCount,
      countdown: 7,
      backgroundColor: '#ffffff',
      lightingColor: '#ffffff',
      mirror: true
    });
    const upload = await request(app)
      .post(`/api/session/${session.id}/files/gif/0`)
      .set('x-session-token', session.sessionToken)
      .set('content-type', 'image/gif')
      .send(jpegBytes);
    expect(upload.status).toBe(415);
  });

  it('serves the GIF to the public share page and inside the ZIP', async () => {
    const session = createSession({
      layoutId: sampleLayout.id,
      layout: sampleLayout,
      photoCount: sampleLayout.photoCount,
      countdown: 7,
      backgroundColor: '#ffffff',
      lightingColor: '#ffffff',
      mirror: true
    });
    const upload = await request(app)
      .post(`/api/session/${session.id}/files/gif/0`)
      .set('x-session-token', session.sessionToken)
      .set('content-type', 'image/gif')
      .send(gifBytes);
    expect(upload.status).toBe(201);

    const inline = await request(app).get(`/api/public/${session.publicToken}/file/${upload.body.id}`);
    expect(inline.status).toBe(200);
    expect(inline.headers['content-type']).toContain('image/gif');

    const zip = await request(app)
      .get(`/api/public/${session.publicToken}/download-all`)
      // @ts-expect-error supertest's parser signature is not worth the noise here
      .buffer(true)
      .parse(bufferParser);
    expect(zip.status).toBe(200);
    expect(Buffer.isBuffer(zip.body)).toBe(true);
    expect((zip.body as Buffer).includes('gif.gif')).toBe(true);
  });

  it('still accepts a GIF after the session is completed', async () => {
    const session = createSession({
      layoutId: singleShotLayout.id,
      layout: singleShotLayout,
      photoCount: singleShotLayout.photoCount,
      countdown: 7,
      backgroundColor: '#ffffff',
      lightingColor: '#ffffff',
      mirror: true
    });
    await request(app)
      .post(`/api/session/${session.id}/files/original/0`)
      .set('x-session-token', session.sessionToken)
      .set('content-type', 'image/jpeg')
      .send(jpegBytes)
      .expect(201);
    await request(app)
      .post(`/api/session/${session.id}/files/final/0`)
      .set('x-session-token', session.sessionToken)
      .set('content-type', 'image/jpeg')
      .send(jpegBytes)
      .expect(201);
    const complete = await request(app)
      .post(`/api/session/${session.id}/complete`)
      .set('x-session-token', session.sessionToken)
      .send('{}');
    expect(complete.status).toBe(202);

    // The booth encodes the GIF in the background; on slow hardware it can
    // finish after the guest has already picked up the strip.
    const upload = await request(app)
      .post(`/api/session/${session.id}/files/gif/0`)
      .set('x-session-token', session.sessionToken)
      .set('content-type', 'image/gif')
      .send(gifBytes);
    expect(upload.status).toBe(201);
  });

  it('replaces (not duplicates) the GIF on re-upload', async () => {
    const session = createSession({
      layoutId: sampleLayout.id,
      layout: sampleLayout,
      photoCount: sampleLayout.photoCount,
      countdown: 7,
      backgroundColor: '#ffffff',
      lightingColor: '#ffffff',
      mirror: true
    });
    const first = await request(app)
      .post(`/api/session/${session.id}/files/gif/0`)
      .set('x-session-token', session.sessionToken)
      .set('content-type', 'image/gif')
      .send(gifBytes);
    expect(first.status).toBe(201);
    const second = await request(app)
      .post(`/api/session/${session.id}/files/gif/0`)
      .set('x-session-token', session.sessionToken)
      .set('content-type', 'image/gif')
      .send(gifBytes);
    expect(second.status).toBe(201);

    const dto = await request(app).get(`/api/session/${session.id}`).set('x-session-token', session.sessionToken);
    expect(dto.body.files.filter((file: { type: string }) => file.type === 'gif')).toHaveLength(1);
  });
});
