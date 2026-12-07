import { useCallback, useEffect, useRef, useState } from 'react';
import type { BoothConfig } from '@photo-booth/shared';

export type CameraStatus = 'unknown' | 'loading' | 'ready' | 'denied' | 'unavailable' | 'disconnected' | 'error';

const messages: Record<string, string> = {
  NotAllowedError: 'ไม่ได้รับสิทธิ์ใช้กล้อง กรุณาอนุญาตในเบราว์เซอร์แล้วลองใหม่',
  SecurityError: 'เบราว์เซอร์ไม่อนุญาตให้ใช้กล้อง กรุณาเปิดผ่าน localhost หรือ HTTPS',
  NotFoundError: 'ไม่พบกล้องที่เลือก กรุณาค้นหาและเลือกกล้องใหม่ในหน้าผู้ดูแล',
  NotReadableError: 'เปิดกล้องไม่ได้ กล้องอาจถูกโปรแกรมอื่นใช้อยู่หรือยังไม่ได้เริ่ม Virtual Camera',
  OverconstrainedError: 'กล้องที่เลือกใช้ความละเอียดนี้ไม่ได้ กรุณาเลือกความละเอียดที่กล้องรองรับ'
};

const stopStream = (stream: MediaStream | null) => stream?.getTracks().forEach(track => track.stop());

const waitForFrame = (video: HTMLVideoElement) => new Promise<void>((resolve, reject) => {
  if (video.videoWidth > 0 && video.readyState >= 2) {
    resolve();
    return;
  }

  let timer: ReturnType<typeof setTimeout>;
  let frameRequest: number | undefined;
  const cleanup = () => {
    clearTimeout(timer);
    if (frameRequest !== undefined && 'cancelVideoFrameCallback' in video) {
      video.cancelVideoFrameCallback(frameRequest);
    }
    video.removeEventListener('loadeddata', ready);
    video.removeEventListener('canplay', ready);
  };
  const finish = (error?: Error) => {
    cleanup();
    error ? reject(error) : resolve();
  };
  const ready = () => {
    if (video.videoWidth > 0) finish();
  };

  video.addEventListener('loadeddata', ready);
  video.addEventListener('canplay', ready);
  if ('requestVideoFrameCallback' in video) frameRequest = video.requestVideoFrameCallback(ready);
  timer = setTimeout(() => finish(new Error('กล้องเชื่อมต่อแล้วแต่ไม่ส่งภาพมา กรุณาตรวจแหล่งภาพใน OBS แล้วลองใหม่')), 10_000);
});

export function useCamera(config: BoothConfig | null) {
  const video = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mounted = useRef(true);
  const requestId = useRef(0);
  const [status, setStatus] = useState<CameraStatus>('unknown');
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState(config?.camera.defaultDeviceId ?? '');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('user');
  const [error, setError] = useState<string | null>(null);

  const stop = useCallback(() => {
    requestId.current += 1;
    stopStream(streamRef.current);
    streamRef.current = null;
    if (video.current) video.current.srcObject = null;
    setStatus('unknown');
  }, []);

  const start = useCallback(async (preferredDevice?: string, nextFacingMode = facingMode) => {
    const currentRequest = ++requestId.current;
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus('unavailable');
      setError(window.isSecureContext
        ? 'เบราว์เซอร์นี้ไม่รองรับการเปิดกล้อง กรุณาใช้ Chrome, Chromium หรือ Edge'
        : 'กล้องใช้ได้เฉพาะผ่าน localhost หรือ HTTPS เท่านั้น');
      return;
    }

    setStatus('loading');
    setError(null);
    stopStream(streamRef.current);
    streamRef.current = null;
    if (video.current) video.current.srcObject = null;

    // Prefer the saved device even if state is still syncing after settings load.
    const selected = preferredDevice !== undefined
      ? preferredDevice
      : deviceId || config?.camera.defaultDeviceId || '';
    // No saved camera yet (fresh install): open the browser's default camera.
    const [width, height] = (config?.camera.resolution ?? '1920x1080').split('x').map(Number);
    const buildConstraints = (withDevice: boolean): MediaTrackConstraints => ({
      width: { ideal: width },
      height: { ideal: height },
      // A stored deviceId only exists on the machine/browser it was read on.
      // Carrying it to another iPad (or even this iPad next week) with `exact:`
      // fails hard with OverconstrainedError and leaves the booth dead.
      ...(withDevice ? { deviceId: { exact: selected } } : {})
    });

    // Try the configured camera first; if it is genuinely gone, open whatever
    // camera the machine has rather than dying. Permission failures (the only
    // other common cause) are NOT recovered — those need the user's tap.
    const requestStream = () => !selected
      ? navigator.mediaDevices!.getUserMedia({ audio: false, video: buildConstraints(false) })
      : navigator.mediaDevices!.getUserMedia({ audio: false, video: buildConstraints(true) })
      .catch(async deviceError => {
        const name = deviceError instanceof DOMException ? deviceError.name : '';
        if (name !== 'NotFoundError' && name !== 'OverconstrainedError') throw deviceError;
        // The booth opens its fallback camera rather than dying. Logged, not
        // shown on the guest screen — the operator sees it in the devtools.
        console.warn(`[camera] saved deviceId ${selected} is unusable (${name}); opened the default camera instead`);
        return navigator.mediaDevices!.getUserMedia({ audio: false, video: buildConstraints(false) });
      });

    try {
      const stream = await requestStream();
      if (!mounted.current || currentRequest !== requestId.current) {
        stopStream(stream);
        return;
      }

      streamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      const target = video.current;
      if (target) {
        target.srcObject = stream;
        target.muted = true;
        await target.play();
        await waitForFrame(target);
      }
      if (!mounted.current || currentRequest !== requestId.current) {
        stopStream(stream);
        return;
      }

      setFacingMode(nextFacingMode);
      if (track?.getSettings().deviceId) setDeviceId(track.getSettings().deviceId!);
      track?.addEventListener('ended', () => {
        if (currentRequest === requestId.current) {
          setStatus('disconnected');
          setError('กล้องถูกตัดการเชื่อมต่อ กรุณาเชื่อมต่อแล้วลองใหม่');
        }
      });
      setStatus('ready');
      setDevices(await navigator.mediaDevices.enumerateDevices()
        .then(items => items.filter(item => item.kind === 'videoinput'))
        .catch(() => []));
    } catch (cause) {
      if (currentRequest !== requestId.current) return;
      const name = cause instanceof DOMException ? cause.name : '';
      const baseMessage = messages[name] ?? (cause instanceof Error ? cause.message : 'ไม่สามารถเปิดกล้องได้');
      setStatus(name === 'NotAllowedError' || name === 'SecurityError'
        ? 'denied'
        : name === 'NotFoundError' || name === 'OverconstrainedError'
          ? 'unavailable'
          : name === 'NotReadableError' ? 'disconnected' : 'error');
      setError(selected
        ? `${baseMessage}${name === 'NotFoundError' || name === 'OverconstrainedError' ? ' ระบบจะไม่สลับไปใช้กล้องโน้ตบุ๊กเอง' : ''}`
        : baseMessage);
    }
  }, [config, deviceId, facingMode]);

  const switchCamera = useCallback(async (id: string) => {
    setDeviceId(id);
    await start(id);
  }, [start]);

  const flip = useCallback(async () => {
    const next = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(next);
    const items = await navigator.mediaDevices.enumerateDevices().catch(() => []);
    const alternate = items.find(item => item.kind === 'videoinput'
      && item.deviceId !== deviceId
      && /back|rear|environment/i.test(item.label));
    if (alternate) await switchCamera(alternate.deviceId);
    else await start('', next);
  }, [deviceId, facingMode, start, switchCamera]);

  useEffect(() => {
    const preferred = config?.camera.defaultDeviceId;
    if (preferred) setDeviceId(preferred);
  }, [config?.camera.defaultDeviceId]);

  useEffect(() => {
    mounted.current = true;
    const onDevices = () => {
      void navigator.mediaDevices.enumerateDevices()
        .then(items => setDevices(items.filter(item => item.kind === 'videoinput')))
        .catch(() => undefined);
    };
    void navigator.mediaDevices?.enumerateDevices()
      .then(items => setDevices(items.filter(item => item.kind === 'videoinput')))
      .catch(() => undefined);
    navigator.mediaDevices?.addEventListener('devicechange', onDevices);
    return () => {
      mounted.current = false;
      requestId.current += 1;
      stopStream(streamRef.current);
      navigator.mediaDevices?.removeEventListener('devicechange', onDevices);
    };
  }, []);

  return { video, status, error, devices, deviceId, facingMode, start, stop, switchCamera, flip };
}
