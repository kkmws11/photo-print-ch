import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { attachDisplayRelay, FRAME_CAMERA, FRAME_EDIT, FRAME_RESULT_BASE, FRAME_REVIEW, type DisplayRelay } from './display-relay.js';

interface RelayEvent {
  data: Buffer;
  binary: boolean;
}

interface TestClient {
  ws: WebSocket;
  next: (timeoutMs?: number) => Promise<RelayEvent>;
  nextJson: (timeoutMs?: number) => Promise<Record<string, unknown>>;
  close: () => void;
}

const openClients: TestClient[] = [];
let openServer: Server | null = null;
let openRelay: DisplayRelay | null = null;

const openClient = (url: string) => new Promise<TestClient>((resolve, reject) => {
  const ws = new WebSocket(url);
  const queue: RelayEvent[] = [];
  const waiters: Array<(event: RelayEvent) => void> = [];
  let failure: Error | null = null;

  const next = (timeoutMs = 1500) => {
    if (queue.length > 0) return Promise.resolve(queue.shift()!);
    if (failure) return Promise.reject(failure);
    return new Promise<RelayEvent>((res, rej) => {
      const timer = setTimeout(() => rej(new Error('timed out waiting for relay message')), timeoutMs);
      waiters.push(event => {
        clearTimeout(timer);
        res(event);
      });
    });
  };

  ws.on('message', (data, isBinary) => {
    const event: RelayEvent = {
      data: Buffer.isBuffer(data) ? data : Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data),
      binary: isBinary
    };
    const waiter = waiters.shift();
    if (waiter) waiter(event);
    else queue.push(event);
  });
  ws.on('open', () => {
    const client: TestClient = {
      ws,
      next,
      nextJson: async (timeoutMs?: number) => JSON.parse((await next(timeoutMs)).data.toString('utf8')) as Record<string, unknown>,
      close: () => ws.close()
    };
    openClients.push(client);
    resolve(client);
  });
  ws.on('error', error => {
    failure = error;
    reject(error);
  });
});

const startRelay = async () => {
  const server = createServer();
  const relay = attachDisplayRelay(server);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  openServer = server;
  openRelay = relay;
  return { base: `ws://127.0.0.1:${port}/ws/display`, relay };
};

afterEach(async () => {
  for (const client of openClients.splice(0)) {
    try { client.ws.terminate(); } catch { /* already closed */ }
  }
  if (openRelay) {
    openRelay.close();
    openRelay = null;
  }
  if (openServer) {
    const server = openServer;
    openServer = null;
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

describe('display preview relay', () => {
  it('relays meta and frames from a paired controller to the display', async () => {
    const { base } = await startRelay();
    const display = await openClient(`${base}?role=display&code=1234`);
    expect(await display.nextJson()).toMatchObject({ type: 'hello', role: 'display', controllerOnline: false });

    const controller = await openClient(`${base}?role=controller&code=1234`);
    expect(await controller.nextJson()).toMatchObject({ type: 'hello', role: 'controller', displayOnline: true });
    expect(await display.nextJson()).toMatchObject({ type: 'controller-status', online: true });
    expect(await controller.nextJson()).toMatchObject({ type: 'display-status', online: true });

    controller.ws.send(JSON.stringify({ type: 'meta', screen: 'camera', countdown: 3 }));
    expect(await display.nextJson()).toEqual({ type: 'meta', screen: 'camera', countdown: 3 });

    const cameraFrame = Buffer.from([FRAME_CAMERA, 0xff, 0xd8, 1, 2, 3]);
    controller.ws.send(cameraFrame);
    const receivedCamera = await display.next();
    expect(receivedCamera.binary).toBe(true);
    expect(receivedCamera.data.equals(cameraFrame)).toBe(true);

    controller.ws.send(JSON.stringify({ type: 'meta', screen: 'edit', countdown: null }));
    expect(await display.nextJson()).toEqual({ type: 'meta', screen: 'edit', countdown: null });
    const editFrame = Buffer.from([FRAME_EDIT, 0xff, 0xd8, 9, 8]);
    controller.ws.send(editFrame);
    expect((await display.next()).data.equals(editFrame)).toBe(true);

    controller.ws.send(JSON.stringify({ type: 'meta', screen: 'review', countdown: null }));
    expect(await display.nextJson()).toEqual({ type: 'meta', screen: 'review', countdown: null });
    const reviewFrame = Buffer.from([FRAME_REVIEW, 0xff, 0xd8, 5, 6, 7]);
    controller.ws.send(reviewFrame);
    expect((await display.next()).data.equals(reviewFrame)).toBe(true);
  });

  it('replays the latest review slide to a reconnecting display', async () => {
    const { base } = await startRelay();
    const controller = await openClient(`${base}?role=controller&code=4321`);
    await controller.nextJson();
    await controller.nextJson();
    controller.ws.send(JSON.stringify({ type: 'meta', screen: 'review', countdown: null }));
    const reviewFrame = Buffer.from([FRAME_REVIEW, 0xff, 0xd8, 4, 4]);
    controller.ws.send(reviewFrame);
    controller.ws.send(Buffer.from([FRAME_CAMERA, 0xff, 0xd8, 1]));

    const display = await openClient(`${base}?role=display&code=4321`);
    expect(await display.nextJson()).toMatchObject({ type: 'hello', controllerOnline: true });
    await controller.nextJson();
    expect(await display.nextJson()).toEqual({ type: 'meta', screen: 'review', countdown: null });
    expect((await display.next()).data.equals(reviewFrame)).toBe(true);
  });

  it('replays the result screen QR meta and its four background photos', async () => {
    const { base } = await startRelay();
    const controller = await openClient(`${base}?role=controller&code=8642`);
    await controller.nextJson();
    await controller.nextJson();
    controller.ws.send(JSON.stringify({
      type: 'meta',
      screen: 'result',
      countdown: null,
      qrUrl: 'https://booth.example.com/p/abc'
    }));
    const resultFrames = [0, 1, 2, 3].map(index => Buffer.from([FRAME_RESULT_BASE + index, 0xff, 0xd8, index]));
    for (const frame of resultFrames) controller.ws.send(frame);

    const display = await openClient(`${base}?role=display&code=8642`);
    expect(await display.nextJson()).toMatchObject({ type: 'hello', controllerOnline: true });
    await controller.nextJson();
    expect(await display.nextJson()).toEqual({
      type: 'meta',
      screen: 'result',
      countdown: null,
      qrUrl: 'https://booth.example.com/p/abc'
    });
    for (const frame of resultFrames) {
      expect((await display.next()).data.equals(frame)).toBe(true);
    }
  });

  it('replays the latest meta and matching frame to a newly connected display', async () => {
    const { base } = await startRelay();
    const controller = await openClient(`${base}?role=controller&code=5678`);
    expect(await controller.nextJson()).toMatchObject({ type: 'hello', displayOnline: false });
    expect(await controller.nextJson()).toMatchObject({ type: 'display-status', online: false });

    controller.ws.send(JSON.stringify({ type: 'meta', screen: 'camera', countdown: null }));
    const cameraFrame = Buffer.from([FRAME_CAMERA, 1, 2]);
    const editFrame = Buffer.from([FRAME_EDIT, 3, 4]);
    controller.ws.send(cameraFrame);
    controller.ws.send(editFrame);
    controller.ws.send(JSON.stringify({ type: 'meta', screen: 'edit', countdown: null }));

    const display = await openClient(`${base}?role=display&code=5678`);
    expect(await display.nextJson()).toMatchObject({ type: 'hello', controllerOnline: true });
    expect(await controller.nextJson()).toMatchObject({ type: 'display-status', online: true });
    expect(await display.nextJson()).toMatchObject({ type: 'meta', screen: 'edit', countdown: null });
    expect((await display.next()).data.equals(editFrame)).toBe(true);
  });

  it('replaces an older display with the newest connection for the same code', async () => {
    const { base } = await startRelay();
    const controller = await openClient(`${base}?role=controller&code=2468`);
    await controller.nextJson();
    const first = await openClient(`${base}?role=display&code=2468`);
    await first.nextJson();
    await controller.nextJson();
    const closed = new Promise<number>(resolve => first.ws.on('close', code => resolve(code)));

    const second = await openClient(`${base}?role=display&code=2468`);
    expect(await second.nextJson()).toMatchObject({ type: 'hello', controllerOnline: true });

    // The old display is closed rather than receiving duplicate frames.
    controller.ws.send(Buffer.from([FRAME_CAMERA, 7]));
    await expect(first.next(300)).rejects.toThrow();
    expect(await closed).toBe(4001);
    expect((await second.next()).data.equals(Buffer.from([FRAME_CAMERA, 7]))).toBe(true);
  });

  it('notifies the display when the controller disconnects and keeps rooms tidy', async () => {
    const { base, relay } = await startRelay();
    const display = await openClient(`${base}?role=display&code=1357`);
    await display.nextJson();
    const controller = await openClient(`${base}?role=controller&code=1357`);
    await controller.nextJson();
    await display.nextJson();
    await controller.nextJson();
    expect(relay.roomCount()).toBe(1);

    controller.close();
    expect(await display.nextJson()).toMatchObject({ type: 'controller-status', online: false });

    // The room (and its cached frames) is released once nobody is connected.
    display.close();
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(relay.roomCount()).toBe(0);
  });

  it('rejects malformed pairing codes and roles', async () => {
    const { base } = await startRelay();
    const statusOf = (url: string) => new Promise<number>((resolve, reject) => {
      const ws = new WebSocket(url);
      ws.on('open', () => { ws.terminate(); reject(new Error('connection should not open')); });
      ws.on('unexpected-response', (_req, res) => resolve(res.statusCode ?? 0));
      ws.on('error', () => undefined);
    });

    expect(await statusOf(`${base}?role=display&code=12`)).toBe(400);
    expect(await statusOf(`${base}?role=viewer&code=1234`)).toBe(400);
    expect(await statusOf(`${base}?role=controller&code=abcd`)).toBe(400);
  });

  it('ignores malformed meta messages from the controller', async () => {
    const { base } = await startRelay();
    const display = await openClient(`${base}?role=display&code=9999`);
    await display.nextJson();
    const controller = await openClient(`${base}?role=controller&code=9999`);
    await controller.nextJson();
    await display.nextJson();
    await controller.nextJson();

    controller.ws.send(JSON.stringify({ type: 'meta', screen: 'hacked', countdown: null }));
    controller.ws.send(JSON.stringify({ type: 'unknown' }));
    controller.ws.send(JSON.stringify({ type: 'meta', screen: 'edit', countdown: 'soon' }));
    expect(await display.nextJson()).toEqual({ type: 'meta', screen: 'edit', countdown: null });
  });
});
