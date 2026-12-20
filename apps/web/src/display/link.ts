import { create } from 'zustand';

/**
 * Controller side of the two-screen preview relay.
 *
 * While the booth is on the camera screen the latest live-preview canvas is
 * sampled into small JPEG frames and pushed over WebSocket (~7 fps, 640px
 * wide). While it is on the editor screen the rendered composition is pushed
 * once per change. While it is on the review screen the captured photos are
 * pushed one by one as a slideshow. The server relays those frames to the
 * `/display` screen paired with the same 4-digit code. Everything stays on the
 * local network; no internet connection is involved.
 */

export type DisplayScreen = 'idle' | 'camera' | 'edit' | 'review' | 'result';
export type LinkConnection = 'idle' | 'connecting' | 'open' | 'reconnecting';

export const FRAME_CAMERA = 0x01;
export const FRAME_EDIT = 0x02;
export const FRAME_REVIEW = 0x03;
/** Result-screen background photos use 0x04..0x07 (4 slots). */
export const FRAME_RESULT_BASE = 0x04;
export const RESULT_PHOTO_SLOTS = 4;

const STORAGE_KEY = 'pb:display-pair-code';
const CAMERA_FRAME_INTERVAL_MS = 140;
const CAMERA_FRAME_MAX_WIDTH = 640;
const CAMERA_FRAME_QUALITY = 0.6;
const EDIT_FRAME_QUALITY = 0.86;
const REVIEW_FRAME_MAX_SIDE = 1280;
const REVIEW_FRAME_QUALITY = 0.85;
const REVIEW_SLIDE_INTERVAL_MS = 1500;
/** Stop pushing frames when the socket is already backed up (slow Wi-Fi). */
const MAX_BUFFERED_BYTES = 256 * 1024;
const INITIAL_RETRY_MS = 800;
const MAX_RETRY_MS = 4000;

interface DisplayLinkState {
  code: string | null;
  connection: LinkConnection;
  displayOnline: boolean;
  connect: (code: string) => void;
  disconnect: () => void;
}

let socket: WebSocket | null = null;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let retryDelay = INITIAL_RETRY_MS;
let desiredCode: string | null = null;
let screen: DisplayScreen = 'idle';
let countdown: number | null = null;
let resultQrUrl: string | null = null;

// Live camera frames
let cameraSource: HTMLCanvasElement | null = null;
let frameCanvas: HTMLCanvasElement | null = null;
let cameraTimer: ReturnType<typeof setInterval> | undefined;
let cameraInFlight = false;

// Editor preview
let lastEditFrame: ArrayBuffer | null = null;
let editToken = 0;

// Review slideshow
let reviewPhotos: string[] = [];
let reviewKey = '';
let reviewIndex = 0;
let reviewTimer: ReturnType<typeof setTimeout> | undefined;
let reviewToken = 0;
let lastReviewFrame: ArrayBuffer | null = null;

// Result screen background photos (up to 4)
let resultPhotos: string[] = [];
let resultKey = '';
let resultToken = 0;
let resultFrames: Array<ArrayBuffer | null> = Array.from({ length: RESULT_PHOTO_SLOTS }, () => null);

export const normalizeDisplayCode = (value: string) => value.replace(/\D/g, '').slice(0, 4);

export const isValidDisplayCode = (value: string) => /^\d{4}$/.test(value);

export function readStoredDisplayCode(): string | null {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored && isValidDisplayCode(stored) ? stored : null;
  } catch {
    return null;
  }
}

function storeCode(code: string | null) {
  try {
    if (code) window.localStorage.setItem(STORAGE_KEY, code);
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // private mode / storage disabled: pairing still works for this page load
  }
}

const socketUrl = (code: string) => {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws/display?role=controller&code=${encodeURIComponent(code)}`;
};

const metaPayload = () => ({
  type: 'meta',
  screen,
  countdown,
  ...(screen === 'result' && resultQrUrl ? { qrUrl: resultQrUrl } : {})
});

const sendMeta = () => {
  if (socket?.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(metaPayload()));
  }
};

const sendFrameIfOpen = (frame: ArrayBuffer) => {
  const current = socket;
  if (!current || current.readyState !== WebSocket.OPEN) return;
  if (current.bufferedAmount > MAX_BUFFERED_BYTES) return;
  current.send(frame);
};

const disposeSocket = () => {
  const previous = socket;
  socket = null;
  if (!previous) return;
  previous.onopen = null;
  previous.onmessage = null;
  previous.onclose = null;
  previous.onerror = null;
  try { previous.close(); } catch { /* already closed */ }
};

const openSocket = () => {
  if (!desiredCode) return;
  disposeSocket();
  const ws = new WebSocket(socketUrl(desiredCode));
  ws.binaryType = 'arraybuffer';
  socket = ws;

  ws.onopen = () => {
    if (socket !== ws) return;
    retryDelay = INITIAL_RETRY_MS;
    useDisplayLinkStore.setState({ connection: 'open' });
    sendMeta();
    if (screen === 'edit' && lastEditFrame) {
      try { ws.send(lastEditFrame); } catch { /* socket closed between checks */ }
    }
    if (screen === 'review' && lastReviewFrame) {
      try { ws.send(lastReviewFrame); } catch { /* socket closed between checks */ }
    }
    if (screen === 'result') {
      for (const frame of resultFrames) {
        if (!frame) continue;
        try { ws.send(frame); } catch { /* socket closed between checks */ }
      }
    }
  };

  ws.onmessage = event => {
    if (socket !== ws || typeof event.data !== 'string') return;
    try {
      const message = JSON.parse(event.data) as { type?: string; displayOnline?: boolean; online?: boolean };
      if (message.type === 'hello') {
        useDisplayLinkStore.setState({ displayOnline: Boolean(message.displayOnline) });
      } else if (message.type === 'display-status') {
        useDisplayLinkStore.setState({ displayOnline: Boolean(message.online) });
      }
    } catch {
      // ignore malformed server messages
    }
  };

  ws.onclose = () => {
    if (socket !== ws) return;
    socket = null;
    if (!desiredCode) return;
    useDisplayLinkStore.setState({ connection: 'reconnecting', displayOnline: false });
    const delay = retryDelay;
    retryDelay = Math.min(MAX_RETRY_MS, Math.round(retryDelay * 1.6));
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => {
      if (desiredCode) openSocket();
    }, delay);
  };

  ws.onerror = () => {
    // onclose always follows and schedules the reconnect.
  };
};

const pushCameraFrame = () => {
  const ws = socket;
  if (!ws || ws.readyState !== WebSocket.OPEN || screen !== 'camera' || !cameraSource) return;
  if (cameraInFlight || ws.bufferedAmount > MAX_BUFFERED_BYTES) return;
  const source = cameraSource;
  if (!source.width || !source.height) return;

  const width = Math.min(CAMERA_FRAME_MAX_WIDTH, source.width);
  const height = Math.max(1, Math.round((source.height * width) / source.width));
  if (!frameCanvas) frameCanvas = document.createElement('canvas');
  if (frameCanvas.width !== width || frameCanvas.height !== height) {
    frameCanvas.width = width;
    frameCanvas.height = height;
  }
  const context = frameCanvas.getContext('2d');
  if (!context) return;
  context.drawImage(source, 0, 0, width, height);

  cameraInFlight = true;
  frameCanvas.toBlob(blob => {
    cameraInFlight = false;
    if (!blob) return;
    void blob.arrayBuffer().then(buffer => {
      const current = socket;
      if (!current || current.readyState !== WebSocket.OPEN || screen !== 'camera') return;
      if (current.bufferedAmount > MAX_BUFFERED_BYTES) return;
      const packet = new Uint8Array(1 + buffer.byteLength);
      packet[0] = FRAME_CAMERA;
      packet.set(new Uint8Array(buffer), 1);
      current.send(packet.buffer);
    }).catch(() => undefined);
  }, 'image/jpeg', CAMERA_FRAME_QUALITY);
};

const ensureCameraLoop = () => {
  if (cameraTimer !== undefined) return;
  cameraTimer = setInterval(pushCameraFrame, CAMERA_FRAME_INTERVAL_MS);
};

const encodePhotoFrame = (
  url: string,
  kind: number,
  token: number,
  isCurrent: () => boolean
): Promise<ArrayBuffer | null> => new Promise(resolve => {
  const image = new Image();
  image.onload = () => {
    if (!isCurrent()) { resolve(null); return; }
    const sourceWidth = image.naturalWidth;
    const sourceHeight = image.naturalHeight;
    if (!sourceWidth || !sourceHeight) { resolve(null); return; }
    const scale = Math.min(1, REVIEW_FRAME_MAX_SIDE / Math.max(sourceWidth, sourceHeight));
    const width = Math.max(1, Math.round(sourceWidth * scale));
    const height = Math.max(1, Math.round(sourceHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) { resolve(null); return; }
    context.drawImage(image, 0, 0, width, height);
    canvas.toBlob(blob => {
      if (!blob || !isCurrent()) { resolve(null); return; }
      void blob.arrayBuffer().then(buffer => {
        if (!isCurrent()) { resolve(null); return; }
        const packet = new Uint8Array(1 + buffer.byteLength);
        packet[0] = kind;
        packet.set(new Uint8Array(buffer), 1);
        resolve(packet.buffer);
      }).catch(() => resolve(null));
    }, 'image/jpeg', REVIEW_FRAME_QUALITY);
  };
  image.onerror = () => resolve(null);
  image.src = url;
});

const sendReviewPhoto = (url: string, token: number) => new Promise<void>(resolve => {
  void encodePhotoFrame(url, FRAME_REVIEW, token, () => token === reviewToken).then(frame => {
    if (!frame || token !== reviewToken) { resolve(); return; }
    lastReviewFrame = frame;
    if (screen === 'review') sendFrameIfOpen(frame);
    resolve();
  });
});

function startReviewSlideshow() {
  clearTimeout(reviewTimer);
  reviewTimer = undefined;
  const token = ++reviewToken;
  if (reviewPhotos.length === 0) return;

  const tick = async () => {
    if (token !== reviewToken) return;
    if (screen !== 'review') {
      reviewTimer = setTimeout(() => { void tick(); }, 250);
      return;
    }
    const url = reviewPhotos[reviewIndex % reviewPhotos.length];
    if (!url) return;
    reviewIndex = (reviewIndex + 1) % reviewPhotos.length;
    await sendReviewPhoto(url, token);
    if (token !== reviewToken) return;
    reviewTimer = setTimeout(() => { void tick(); }, REVIEW_SLIDE_INTERVAL_MS);
  };
  void tick();
}

/** Start/update the slideshow shown on the display during the review screen. */
export function setReviewSlideshow(urls: string[]) {
  const key = urls.join('|');
  if (key === reviewKey) return;
  reviewKey = key;
  reviewPhotos = [...urls];
  reviewIndex = 0;
  lastReviewFrame = null;
  startReviewSlideshow();
}

function publishResultPhotos() {
  const token = ++resultToken;
  if (resultPhotos.length === 0) return;
  void (async () => {
    for (let index = 0; index < RESULT_PHOTO_SLOTS; index++) {
      const url = resultPhotos[index];
      if (!url) continue;
      if (token !== resultToken) return;
      const frame = await encodePhotoFrame(url, FRAME_RESULT_BASE + index, token, () => token === resultToken);
      if (!frame || token !== resultToken) return;
      resultFrames[index] = frame;
      if (screen === 'result') sendFrameIfOpen(frame);
    }
  })();
}

/** Set the up-to-4 captured photos shown faintly behind the QR code on /display. */
export function setResultPhotos(urls: string[]) {
  const next = urls.slice(0, RESULT_PHOTO_SLOTS);
  const key = next.join('|');
  if (key === resultKey) return;
  resultKey = key;
  resultPhotos = next;
  resultFrames = Array.from({ length: RESULT_PHOTO_SLOTS }, () => null);
  publishResultPhotos();
}

/** QR destination shown on the display result screen; null hides the QR. */
export function setResultQr(url: string | null) {
  if (resultQrUrl === url) return;
  resultQrUrl = url;
  if (screen === 'result') sendMeta();
}

function connectInternal(rawCode: string) {
  const code = normalizeDisplayCode(rawCode);
  if (!isValidDisplayCode(code)) return;
  desiredCode = code;
  storeCode(code);
  clearTimeout(retryTimer);
  retryDelay = INITIAL_RETRY_MS;
  useDisplayLinkStore.setState({ code, connection: 'connecting', displayOnline: false });
  ensureCameraLoop();
  openSocket();
}

function disconnectInternal() {
  desiredCode = null;
  countdown = null;
  resultQrUrl = null;
  lastEditFrame = null;
  editToken += 1;
  lastReviewFrame = null;
  reviewPhotos = [];
  reviewKey = '';
  reviewToken += 1;
  resultPhotos = [];
  resultKey = '';
  resultToken += 1;
  resultFrames = Array.from({ length: RESULT_PHOTO_SLOTS }, () => null);
  clearTimeout(reviewTimer);
  reviewTimer = undefined;
  clearTimeout(retryTimer);
  retryTimer = undefined;
  disposeSocket();
  storeCode(null);
  useDisplayLinkStore.setState({ code: null, connection: 'idle', displayOnline: false });
}

export const useDisplayLinkStore = create<DisplayLinkState>(() => ({
  code: null,
  connection: 'idle',
  displayOnline: false,
  connect: code => connectInternal(code),
  disconnect: () => disconnectInternal()
}));

/** Reconnect automatically to the last paired display code after a refresh. */
export function restoreDisplayLink() {
  if (desiredCode) return;
  const stored = readStoredDisplayCode();
  if (stored) connectInternal(stored);
}

export function setDisplayScreen(next: DisplayScreen) {
  if (screen === next) return;
  const previous = screen;
  screen = next;
  if (next !== 'camera') countdown = null;
  sendMeta();

  if (previous === 'review' && next !== 'review') {
    clearTimeout(reviewTimer);
    reviewTimer = undefined;
    reviewToken += 1;
  }
  if (next === 'review' && previous !== 'review' && reviewPhotos.length > 0) {
    reviewIndex = 0;
    startReviewSlideshow();
  }
  if (next === 'result' && previous !== 'result') {
    if (resultPhotos.length > 0 && resultFrames.every(frame => frame === null)) {
      publishResultPhotos();
    } else if (resultPhotos.length > 0) {
      // End the result screen with the latest captured photos, even if the
      // slideshow was already encoded before entering this screen.
      for (const frame of resultFrames) {
        if (frame) sendFrameIfOpen(frame);
      }
    }
  }
}

export function setDisplayCountdown(value: number | null) {
  const next = typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.floor(value))
    : null;
  if (countdown === next) return;
  countdown = next;
  if (screen === 'camera') sendMeta();
}

export function setCameraSource(canvas: HTMLCanvasElement | null) {
  cameraSource = canvas;
}

/** Publish the current editor composition (already cropped/rendered canvas). */
export function publishEditCanvas(canvas: HTMLCanvasElement) {
  if (!canvas.width || !canvas.height) return;
  const token = ++editToken;
  canvas.toBlob(blob => {
    if (!blob || token !== editToken) return;
    void blob.arrayBuffer().then(buffer => {
      if (token !== editToken) return;
      const packet = new Uint8Array(1 + buffer.byteLength);
      packet[0] = FRAME_EDIT;
      packet.set(new Uint8Array(buffer), 1);
      lastEditFrame = packet.buffer;
      if (screen === 'edit') sendFrameIfOpen(packet.buffer);
    }).catch(() => undefined);
  }, 'image/jpeg', EDIT_FRAME_QUALITY);
}

/** Test-only reset of module state. */
export function __resetDisplayLinkForTests() {
  disconnectInternal();
  cameraSource = null;
  frameCanvas = null;
  screen = 'idle';
  resultQrUrl = null;
  if (cameraTimer !== undefined) {
    clearInterval(cameraTimer);
    cameraTimer = undefined;
  }
  cameraInFlight = false;
  retryDelay = INITIAL_RETRY_MS;
}
