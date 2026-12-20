import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BoothConfig } from '@photo-booth/shared';
import { brandingLogoUrls, brandingText, displayAdIntervalSeconds, displayAdUrls } from '@photo-booth/shared';
import * as api from '../api';
import { FRAME_CAMERA, FRAME_EDIT, FRAME_RESULT_BASE, FRAME_REVIEW, RESULT_PHOTO_SLOTS, isValidDisplayCode } from '../display/link';
import type { DisplayScreen } from '../display/link';
import { QR } from '../components/QR';

const CODE_KEY = 'pb:display-screen-code';

const generateCode = () => {
  const values = new Uint32Array(1);
  crypto.getRandomValues(values);
  return String(1000 + ((values[0] ?? 0) % 9000));
};

const initialCode = () => {
  try {
    const stored = window.localStorage.getItem(CODE_KEY);
    if (stored && isValidDisplayCode(stored)) return stored;
  } catch {
    // storage disabled: a fresh code still works for this page load
  }
  const code = generateCode();
  try { window.localStorage.setItem(CODE_KEY, code); } catch { /* ignore */ }
  return code;
};

type DisplayStatus = 'connecting' | 'open' | 'reconnecting';
type FrameKind = typeof FRAME_CAMERA | typeof FRAME_EDIT | typeof FRAME_REVIEW;
interface FrameState { url: string; kind: FrameKind }

export function DisplayPage() {
  const [code, setCode] = useState(initialCode);
  const [status, setStatus] = useState<DisplayStatus>('connecting');
  const [controllerOnline, setControllerOnline] = useState(false);
  const [screen, setScreen] = useState<DisplayScreen>('idle');
  const [countdown, setCountdown] = useState<number | null>(null);
  const [frame, setFrame] = useState<FrameState | null>(null);
  const [config, setConfig] = useState<BoothConfig | null>(null);
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [resultFrames, setResultFrames] = useState<Array<string | null>>(() => Array.from({ length: RESULT_PHOTO_SLOTS }, () => null));

  const frameUrlRef = useRef<string | null>(null);
  const frameSeq = useRef(0);
  const frameArrival = useRef(0);
  const shownArrival = useRef(0);
  const resultUrlsRef = useRef<Array<string | null>>(Array.from({ length: RESULT_PHOTO_SLOTS }, () => null));

  useEffect(() => {
    let active = true;
    api.getConfig().then(value => { if (active) setConfig(value); }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  const clearResultFrames = useCallback(() => {
    for (let index = 0; index < resultUrlsRef.current.length; index++) {
      const url = resultUrlsRef.current[index];
      if (url) URL.revokeObjectURL(url);
      resultUrlsRef.current[index] = null;
    }
    setResultFrames(Array.from({ length: RESULT_PHOTO_SLOTS }, () => null));
  }, []);

  const releaseFrame = useCallback(() => {
    frameSeq.current += 1;
    shownArrival.current = 0;
    if (frameUrlRef.current) {
      URL.revokeObjectURL(frameUrlRef.current);
      frameUrlRef.current = null;
    }
    setFrame(null);
    for (let index = 0; index < resultUrlsRef.current.length; index++) {
      const url = resultUrlsRef.current[index];
      if (url) URL.revokeObjectURL(url);
      resultUrlsRef.current[index] = null;
    }
    setResultFrames(Array.from({ length: RESULT_PHOTO_SLOTS }, () => null));
  }, []);

  const showFrame = useCallback((buffer: ArrayBuffer, kind: number) => {
    if (kind >= FRAME_RESULT_BASE && kind < FRAME_RESULT_BASE + RESULT_PHOTO_SLOTS) {
      const index = kind - FRAME_RESULT_BASE;
      const url = URL.createObjectURL(new Blob([buffer.slice(1)], { type: 'image/jpeg' }));
      const previous = resultUrlsRef.current[index];
      resultUrlsRef.current[index] = url;
      setResultFrames(current => {
        const next = [...current];
        next[index] = url;
        return next;
      });
      if (previous) URL.revokeObjectURL(previous);
      return;
    }
    if (kind !== FRAME_CAMERA && kind !== FRAME_EDIT && kind !== FRAME_REVIEW) return;
    // First byte is the frame kind; the JPEG payload starts at byte 1.
    const url = URL.createObjectURL(new Blob([buffer.slice(1)], { type: 'image/jpeg' }));
    const generation = frameSeq.current;
    const arrival = ++frameArrival.current;
    const image = new Image();
    image.onload = () => {
      // Drop frames from a previous pairing/connection or ones older than the
      // latest frame already on screen, but never starve on a slow display:
      // a frame that finishes decoding is always shown even if newer ones are
      // still decoding behind it.
      if (generation !== frameSeq.current || arrival < shownArrival.current) {
        URL.revokeObjectURL(url);
        return;
      }
      shownArrival.current = arrival;
      const previous = frameUrlRef.current;
      frameUrlRef.current = url;
      setFrame({ url, kind: kind as FrameKind });
      if (previous) URL.revokeObjectURL(previous);
    };
    image.onerror = () => URL.revokeObjectURL(url);
    image.src = url;
  }, []);

  useEffect(() => () => {
    frameSeq.current += 1;
    if (frameUrlRef.current) {
      URL.revokeObjectURL(frameUrlRef.current);
      frameUrlRef.current = null;
    }
    for (const url of resultUrlsRef.current) {
      if (url) URL.revokeObjectURL(url);
    }
    resultUrlsRef.current = Array.from({ length: RESULT_PHOTO_SLOTS }, () => null);
  }, []);

  useEffect(() => {
    let disposed = false;
    let socket: WebSocket | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let retryDelay = 800;

    releaseFrame();
    setScreen('idle');
    setCountdown(null);
    setQrUrl(null);
    setControllerOnline(false);
    setStatus('connecting');

    const open = () => {
      if (disposed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/display?role=display&code=${encodeURIComponent(code)}`);
      ws.binaryType = 'arraybuffer';
      socket = ws;

      ws.onopen = () => {
        if (socket !== ws) return;
        retryDelay = 800;
        setStatus('open');
      };

      ws.onmessage = event => {
        if (socket !== ws) return;
        if (typeof event.data === 'string') {
          try {
            const message = JSON.parse(event.data) as {
              type?: string;
              controllerOnline?: boolean;
              online?: boolean;
              screen?: DisplayScreen;
              countdown?: number | null;
              qrUrl?: string | null;
            };
            if (message.type === 'hello') {
              setControllerOnline(Boolean(message.controllerOnline));
            } else if (message.type === 'controller-status') {
              setControllerOnline(Boolean(message.online));
            } else if (message.type === 'meta' && typeof message.screen === 'string') {
              setScreen(message.screen);
              setCountdown(typeof message.countdown === 'number' ? message.countdown : null);
              setQrUrl(message.screen === 'result' && typeof message.qrUrl === 'string' ? message.qrUrl : null);
              if (message.screen !== 'result') clearResultFrames();
            }
          } catch {
            // ignore malformed server messages
          }
          return;
        }
        const binary = event.data as unknown;
        const handleBinary = async (data: unknown) => {
          let buffer: ArrayBuffer | null = null;
          if (data instanceof ArrayBuffer) buffer = data;
          else if (typeof Blob !== 'undefined' && data instanceof Blob) buffer = await data.arrayBuffer();
          else if (ArrayBuffer.isView(data)) buffer = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
          if (!buffer || buffer.byteLength === 0) return;
          const kind = new Uint8Array(buffer, 0, 1)[0];
          if (kind !== undefined && (kind === FRAME_CAMERA || kind === FRAME_EDIT || kind === FRAME_REVIEW || (kind >= FRAME_RESULT_BASE && kind < FRAME_RESULT_BASE + RESULT_PHOTO_SLOTS))) {
            showFrame(buffer, kind);
          }
        };
        void handleBinary(binary).catch(() => undefined);
      };

      ws.onclose = () => {
        if (socket !== ws) return;
        socket = null;
        if (disposed) return;
        setStatus('reconnecting');
        setControllerOnline(false);
        const wait = retryDelay;
        retryDelay = Math.min(4000, Math.round(retryDelay * 1.6));
        retryTimer = setTimeout(open, wait);
      };

      ws.onerror = () => {
        // onclose schedules the reconnect.
      };
    };

    open();

    return () => {
      disposed = true;
      clearTimeout(retryTimer);
      const current = socket;
      socket = null;
      if (current) {
        current.onopen = null;
        current.onmessage = null;
        current.onclose = null;
        current.onerror = null;
        try { current.close(); } catch { /* already closed */ }
      }
    };
  }, [code, clearResultFrames, releaseFrame, showFrame]);

  const logos = useMemo(() => brandingLogoUrls(config?.branding), [config?.branding]);
  const brandText = useMemo(() => brandingText(config?.branding), [config?.branding]);
  const ads = useMemo(() => displayAdUrls(config?.displayAds), [config?.displayAds]);
  const adIntervalMs = displayAdIntervalSeconds(config?.displayAdInterval) * 1000;
  const [adIndex, setAdIndex] = useState(0);

  useEffect(() => {
    setAdIndex(0);
    if (ads.length <= 1) return;
    const timer = window.setInterval(() => {
      setAdIndex(current => (current + 1) % ads.length);
    }, adIntervalMs);
    return () => window.clearInterval(timer);
  }, [ads, adIntervalMs]);

  const regenerate = () => {
    let next = generateCode();
    while (next === code) next = generateCode();
    try { window.localStorage.setItem(CODE_KEY, next); } catch { /* ignore */ }
    setCode(next);
  };

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    } else {
      void document.documentElement.requestFullscreen().catch(() => undefined);
    }
  };

  if (!controllerOnline) {
    return (
      <main className="display-root display-root--pairing" onDoubleClick={toggleFullscreen}>
        <div className="display-pair">
          <p className="display-pair__eyebrow">PHOTO BOOTH · จอพรีวิว</p>
          <h1>กรอกรหัสนี้บน iPad</h1>
          <div className="display-pair__code" aria-label={`รหัสคู่จอ ${code.split('').join(' ')}`}>
            {code.split('').map((digit, index) => <span key={index}>{digit}</span>)}
          </div>
          <p className="display-pair__hint">
            เปิดหน้า <code>/booth</code> บน iPad แล้วกดปุ่มจอพรีวิว (ไอคอนมุมขวาล่าง)
            จากนั้นกรอกรหัส 4 หลักนี้
          </p>
          <p className={`display-pair__status is-${status}`} role="status" aria-live="polite">
            {status === 'open' ? 'พร้อมเชื่อมต่อ — รอ iPad กรอกรหัส' : 'กำลังเชื่อมต่อเซิร์ฟเวอร์…'}
          </p>
          <button type="button" className="display-pair__regen" onClick={regenerate}>
            สร้างรหัสใหม่
          </button>
        </div>
      </main>
    );
  }

  const showCamera = screen === 'camera' && frame?.kind === FRAME_CAMERA;
  const showEdit = screen === 'edit' && frame?.kind === FRAME_EDIT;
  const showReview = screen === 'review' && frame?.kind === FRAME_REVIEW;
  const waitingForFrame = (screen === 'camera' || screen === 'edit' || screen === 'review') && !showCamera && !showEdit && !showReview;

  return (
    <main className={`display-root display-root--${screen}`} onDoubleClick={toggleFullscreen}>
      {showCamera || showEdit || showReview ? (
        <img
          className="display-frame"
          src={frame!.url}
          alt={screen === 'camera' ? 'ภาพพรีวิวสดจากกล้อง' : screen === 'edit' ? 'ภาพที่กำลังตกแต่ง' : 'ภาพถ่ายที่กำลังตรวจ'}
          draggable={false}
        />
      ) : waitingForFrame ? (
        <div className="display-wait" role="status">
          <span className="display-wait__spinner" aria-hidden="true" />
          <span>กำลังรอภาพ…</span>
          <small className="display-wait__hint">ตรวจสอบว่า iPad เปิดหน้า /booth อยู่ และเชื่อมต่อจอพรีวิวแล้ว</small>
        </div>
      ) : screen === 'result' ? (
        <div className="display-result">
          <div className="display-result__bg" aria-hidden="true">
            {resultFrames.map((url, index) => (
              url ? (
                <img key={index} src={url} alt="" draggable={false} />
              ) : (
                <span key={index} className="display-result__slot" />
              )
            ))}
          </div>
          <div className="display-result__scrim" aria-hidden="true" />
          <div className="display-result__qr">
            {qrUrl ? (
              <QR value={qrUrl} size={420} />
            ) : (
              <span className="display-result__qr-pending" aria-hidden="true" />
            )}
            <p>สแกน QR รับภาพ</p>
          </div>
        </div>
      ) : ads.length > 0 ? (
        <div className="display-ads" aria-label="โฆษณา">
          {ads.map((url, index) => (
            <img
              key={url}
              className={`display-ads__image${index === adIndex % ads.length ? ' is-active' : ''}`}
              src={url}
              alt=""
              aria-hidden={index !== adIndex % ads.length}
              draggable={false}
            />
          ))}
          {(logos.length > 0 || brandText) && (
            <div className="display-ads__caption">
              {logos.length > 0 && (
                <div className="display-ads__logos">
                  {logos.map((logo, index) => (
                    <img key={`${index}-${logo.slice(0, 48)}`} src={logo} alt="" draggable={false} />
                  ))}
                </div>
              )}
              {brandText && (
                <div className="display-ads__text">
                  <strong>{brandText}</strong>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="display-idle">
          {logos.length > 0 && (
            <div className="display-idle__logos">
              {logos.map((logo, index) => (
                <img key={`${index}-${logo.slice(0, 48)}`} src={logo} alt="" draggable={false} />
              ))}
            </div>
          )}
          {brandText && <h1>{brandText}</h1>}
        </div>
      )}

      {screen === 'camera' && countdown !== null && countdown > 0 && (
        <div className="display-countdown" role="status" aria-live="assertive">
          <strong key={countdown}>{countdown}</strong>
        </div>
      )}

      <div className="display-badge" aria-hidden="true">
        <i className="is-on" /> จอพรีวิว · รหัส {code}
      </div>
    </main>
  );
}
