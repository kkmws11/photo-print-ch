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

/** Minimal EBML/WebM header (a valid MediaRecorder webm container prefix). */
const webmBytes = Buffer.from([
  0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0xf7, 0x81, 0x01, 0x42, 0xf2, 0x81,
  0x04, 0x42, 0xf3, 0x81, 0x08, 0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6d
]);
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

describe('Video uploads', () => {
  const app = createApp();

  it('accepts a WebM and lists it on the session', async () => {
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
      .post(`/api/session/${session.id}/files/video/0`)
      .set('x-session-token', session.sessionToken)
      .set('content-type', 'video/webm')
      .send(webmBytes);
    expect(upload.status).toBe(201);
    expect(upload.body.type).toBe('video');

    const dto = await request(app).get(`/api/session/${session.id}`).set('x-session-token', session.sessionToken);
    const video = dto.body.files.find((file: { type: string }) => file.type === 'video');
    expect(video).toBeTruthy();
    expect(video.mimeType).toBe('video/webm');
  });

  it('rejects a non-video payload in the video slot', async () => {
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
      .post(`/api/session/${session.id}/files/video/0`)
      .set('x-session-token', session.sessionToken)
      .set('content-type', 'video/webm')
      .send(jpegBytes);
    expect(upload.status).toBe(415);
  });

  it('serves the video to the public share page and inside the ZIP', async () => {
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
      .post(`/api/session/${session.id}/files/video/0`)
      .set('x-session-token', session.sessionToken)
      .set('content-type', 'video/webm')
      .send(webmBytes);
    expect(upload.status).toBe(201);

    const inline = await request(app).get(`/api/public/${session.publicToken}/file/${upload.body.id}`);
    expect(inline.status).toBe(200);
    expect(inline.headers['content-type']).toContain('video/webm');

    const zip = await request(app)
      .get(`/api/public/${session.publicToken}/download-all`)
      // @ts-expect-error supertest's parser signature is not worth the noise here
      .buffer(true)
      .parse(bufferParser);
    expect(zip.status).toBe(200);
    expect(Buffer.isBuffer(zip.body)).toBe(true);
    expect((zip.body as Buffer).includes('video.webm')).toBe(true);
  });

  it('still accepts a video after the session is completed', async () => {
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

    const upload = await request(app)
      .post(`/api/session/${session.id}/files/video/0`)
      .set('x-session-token', session.sessionToken)
      .set('content-type', 'video/webm')
      .send(webmBytes);
    expect(upload.status).toBe(201);
  });

  it('replaces (not duplicates) the video on re-upload', async () => {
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
      .post(`/api/session/${session.id}/files/video/0`)
      .set('x-session-token', session.sessionToken)
      .set('content-type', 'video/webm')
      .send(webmBytes);
    expect(first.status).toBe(201);
    const second = await request(app)
      .post(`/api/session/${session.id}/files/video/0`)
      .set('x-session-token', session.sessionToken)
      .set('content-type', 'video/webm')
      .send(webmBytes);
    expect(second.status).toBe(201);

    const dto = await request(app).get(`/api/session/${session.id}`).set('x-session-token', session.sessionToken);
    expect(dto.body.files.filter((file: { type: string }) => file.type === 'video')).toHaveLength(1);
  });
});
