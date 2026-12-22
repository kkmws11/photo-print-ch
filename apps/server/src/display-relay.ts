import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer, type RawData } from 'ws';
import { logger } from './logger.js';

/**
 * Two-screen preview relay.
 *
 * The controller (`/booth`, usually an iPad) and the preview display
 * (`/display`, usually a TV) never talk to each other directly. Both open one
 * WebSocket to this server with the same 4-digit pairing code:
 *
 *   /ws/display?role=controller&code=1234
 *   /ws/display?role=display&code=1234
 *
 * The controller pushes small JPEG frames prefixed with a one-byte kind:
 *   0x01 live camera preview
 *   0x02 rendered editor preview
 * and JSON meta messages (`screen`, `countdown`). The server keeps only the
 * latest frame/meta in memory, so a display that reconnects catches up
 * instantly and nothing touches the database or the internet.
 */

const CODE_PATTERN = /^\d{4}$/;
export const FRAME_CAMERA = 0x01;
export const FRAME_EDIT = 0x02;
export const FRAME_REVIEW = 0x03;
const MAX_PAYLOAD_BYTES = 1024 * 1024;
/** Skip frames for a display whose socket is backed up (slow Wi-Fi) instead of buffering. */
const MAX_BUFFERED_BYTES = 512 * 1024;
const HEARTBEAT_MS = 30_000;

type Role = 'controller' | 'display';
type Screen = 'idle' | 'camera' | 'edit' | 'review' | 'result';

interface Meta {
  type: 'meta';
  screen: Screen;
  countdown: number | null;
  qrUrl?: string;
  videoUrl?: string;
  photoUrls?: string[];
}

interface Room {
  code: string;
  controller: WebSocket | null;
  display: WebSocket | null;
  meta: Meta | null;
  cameraFrame: Buffer | null;
  editFrame: Buffer | null;
  reviewFrame: Buffer | null;
}

export interface DisplayRelay {
  close: () => void;
  /** Exposed for tests to inspect/clear relay state. */
  roomCount: () => number;
}

const SCREENS: ReadonlySet<string> = new Set(['idle', 'camera', 'edit', 'review', 'result']);

const sanitizeMeta = (raw: unknown): Meta | null => {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  if (typeof value.screen !== 'string' || !SCREENS.has(value.screen)) return null;
  const countdown = typeof value.countdown === 'number' && Number.isFinite(value.countdown)
    ? Math.max(0, Math.min(99, Math.floor(value.countdown)))
    : null;
  const rawQr = typeof value.qrUrl === 'string' ? value.qrUrl.trim() : '';
  const qrUrl = /^https?:\/\//i.test(rawQr) ? rawQr.slice(0, 2048) : '';
  const rawVideo = typeof value.videoUrl === 'string' ? value.videoUrl.trim() : '';
  const videoUrl = (/^https?:\/\//i.test(rawVideo) || rawVideo.startsWith('/api/')) ? rawVideo.slice(0, 2048) : '';
  const photoUrls = Array.isArray(value.photoUrls) ? value.photoUrls.filter((url): url is string => typeof url === 'string' && url.startsWith('/api/public/') && url.length <= 2048).slice(0, 4) : [];
  return {
    type: 'meta',
    screen: value.screen as Screen,
    countdown,
    ...(qrUrl ? { qrUrl } : {}),
    ...(videoUrl ? { videoUrl } : {}),
    ...(photoUrls.length ? { photoUrls } : {})
  };
};

const sendJson = (socket: WebSocket | null, payload: unknown) => {
  if (!socket || socket.readyState !== WebSocket.OPEN) return;
  socket.send(JSON.stringify(payload));
};

const sendFrame = (socket: WebSocket | null, frame: Buffer | null) => {
  if (!frame || !socket || socket.readyState !== WebSocket.OPEN) return;
  if (socket.bufferedAmount > MAX_BUFFERED_BYTES) return;
  socket.send(frame);
};

const toBuffer = (data: RawData): Buffer => {
  if (Buffer.isBuffer(data)) return data;
  if (Array.isArray(data)) return Buffer.concat(data);
  return Buffer.from(data);
};

const rejectUpgrade = (socket: Duplex, status: string) => {
  socket.write(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
  socket.destroy();
};

export function attachDisplayRelay(server: Server): DisplayRelay {
  const rooms = new Map<string, Room>();
  const attempts = new Map<string, {count:number;until:number}>();
  const alive = new WeakMap<WebSocket, boolean>();
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD_BYTES });

  const getRoom = (code: string): Room => {
    let room = rooms.get(code);
    if (!room) {
      room = { code, controller: null, display: null, meta: null, cameraFrame: null, editFrame: null, reviewFrame: null };
      rooms.set(code, room);
    }
    return room;
  };

  const dropRoomIfEmpty = (room: Room) => {
    if (!room.controller && !room.display) {
      rooms.delete(room.code);
    }
  };

  const frameForMeta = (room: Room): Buffer | null => {
    if (room.meta?.screen === 'edit') return room.editFrame ?? room.cameraFrame;
    if (room.meta?.screen === 'camera') return room.cameraFrame;
    if (room.meta?.screen === 'review') return room.reviewFrame;
    return null;
  };

  const accept = (socket: WebSocket, role: Role, code: string) => {
    const room = getRoom(code);
    alive.set(socket, true);
    socket.on('pong', () => alive.set(socket, true));

    if (role === 'controller') {
      const previous = room.controller;
      room.controller = socket;
      if (previous && previous !== socket) {
        previous.close(4001, 'replaced');
      }
      sendJson(socket, { type: 'hello', role, code, displayOnline: Boolean(room.display) });
      sendJson(room.display, { type: 'controller-status', online: true });
      sendJson(socket, { type: 'display-status', online: Boolean(room.display) });
    } else {
      const previous = room.display;
      room.display = socket;
      if (previous && previous !== socket) {
        previous.close(4001, 'replaced');
      }
      sendJson(socket, { type: 'hello', role, code, controllerOnline: Boolean(room.controller) });
      sendJson(room.controller, { type: 'display-status', online: true });
      // Replay the latest state so a freshly opened or reconnected display is
      // never blank while it waits for the next frame.
      if (room.meta) sendJson(socket, room.meta);
      sendFrame(socket, frameForMeta(room));
    }

    socket.on('message', (data, isBinary) => {
      if (role !== 'controller' || room.controller !== socket) return;
      if (isBinary) {
        const frame = toBuffer(data);
        if (frame.length < 2) return;
        const kind = frame[0];
        if (kind === undefined) return;
        if (kind === FRAME_CAMERA) room.cameraFrame = frame;
        else if (kind === FRAME_EDIT) room.editFrame = frame;
        else if (kind === FRAME_REVIEW) room.reviewFrame = frame;
        else return;
        sendFrame(room.display, frame);
        return;
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(data.toString());
      } catch {
        return;
      }
      if (!parsed || typeof parsed !== 'object' || (parsed as { type?: unknown }).type !== 'meta') return;
      const meta = sanitizeMeta(parsed);
      if (!meta) return;
      room.meta = meta;
      sendJson(room.display, meta);
    });

    const detach = () => {
      alive.delete(socket);
      if (role === 'controller' && room.controller === socket) {
        room.controller = null;
        sendJson(room.display, { type: 'controller-status', online: false });
      }
      if (role === 'display' && room.display === socket) {
        room.display = null;
        sendJson(room.controller, { type: 'display-status', online: false });
      }
      dropRoomIfEmpty(room);
    };

    socket.on('close', detach);
    socket.on('error', () => {
      try { socket.terminate(); } catch { /* already gone */ }
      detach();
    });
  };

  const onUpgrade = (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    let url: URL;
    try {
      url = new URL(req.url ?? '', 'http://localhost');
    } catch {
      return;
    }
    if (url.pathname !== '/ws/display') return;
    const role = url.searchParams.get('role');
    const code = url.searchParams.get('code') ?? '';
    if ((role !== 'controller' && role !== 'display') || !CODE_PATTERN.test(code)) {
      rejectUpgrade(socket, '400 Bad Request');
      return;
    }
    const origin = req.headers.origin;
    if (origin) {
      try { if (new URL(origin).host !== req.headers.host) { rejectUpgrade(socket, '403 Forbidden'); return; } }
      catch { rejectUpgrade(socket, '403 Forbidden'); return; }
    }
    const source = req.socket.remoteAddress ?? 'unknown';
    const stamp = Date.now();
    const old = attempts.get(source);
    const attempt = old && old.until > stamp ? old : { count: 0, until: stamp + 60_000 };
    attempt.count++;
    attempts.set(source, attempt);
    if (attempt.count > 60 || wss.clients.size >= 128) { rejectUpgrade(socket, '429 Too Many Requests'); return; }
    wss.handleUpgrade(req, socket, head, ws => accept(ws, role as Role, code));
  };

  server.on('upgrade', onUpgrade);

  const heartbeat = setInterval(() => {
    for (const [source, attempt] of attempts) if (attempt.until <= Date.now()) attempts.delete(source);
    for (const client of wss.clients) {
      if (alive.get(client) === false) {
        client.terminate();
        continue;
      }
      alive.set(client, false);
      try { client.ping(); } catch { /* closing */ }
    }
  }, HEARTBEAT_MS);
  heartbeat.unref?.();

  const close = () => {
    clearInterval(heartbeat);
    server.off('upgrade', onUpgrade);
    for (const client of wss.clients) {
      try { client.terminate(); } catch { /* already closed */ }
    }
    wss.close();
    rooms.clear();
  };

  logger.info('Display preview relay ready', { path: '/ws/display' });
  return { close, roomCount: () => rooms.size };
}
