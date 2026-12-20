import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { CapturedPhoto } from '@photo-booth/shared';
import { captureFrame, playCountdownTone } from '../camera/capture';
import { sessionVideoRecorder, SAMPLE_INTERVAL_MS, type StripVideoRecorder } from '../camera/stripVideo';
import { useCamera } from '../camera/useCamera';
import { coverCrop, layoutCellAspect } from '../camera/crop';
import * as api from '../api';
import { useBoothStore } from './store';
import { BoothHeader, Btn, ErrorBanner, Loader } from './ui';
import { setCameraSource, setDisplayCountdown } from '../display/link';

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

const ClockIcon = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 1.8" />
  </svg>
);

const MirrorIcon = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3v18" />
    <path d="M8 7 4 12l4 5" />
    <path d="m16 7 4 5-4 5" />
  </svg>
);

const FlashIcon = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M13 2 4.5 13.5H11L9.5 22 18 10.5h-6.5L13 2Z" />
  </svg>
);

const VideoIcon = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="2.5" y="5" width="19" height="14" rx="2.5" />
    <path d="M10.5 9.5v5l4.5-2.5-4.5-2.5Z" fill="currentColor" stroke="none" />
  </svg>
);

const GifIcon = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 9a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3Z" />
    <path d="M8.6 12.6 10.9 15l2.4-3.9M14.5 10v5M14.5 10h2.2M14.5 12.4h1.8M14.5 15h2.2M10.4 10H8.3" strokeWidth="1.6" />
  </svg>
);



export function CameraReady() {
  const store = useBoothStore();
  const camera = useCamera(store.config);
  const lock = useRef(false);
  const livePreview = useRef<HTMLCanvasElement>(null);
  const videoRecorder = useRef<StripVideoRecorder | null>(null);
  const videoSampler = useRef<number | null>(null);

  const [phase, setPhase] = useState<'idle' | 'countdown' | 'capturing' | 'saving'>('idle');
  const [count, setCount] = useState(0);
  const [recDebug, setRecDebug] = useState<{ mime: string | null; chunks: number; bytes: number; state: string | null } | null>(null);

  // Expose the live preview canvas to the two-screen relay and mirror the
  // countdown onto the preview display. Both clean up when leaving the camera.
  useEffect(() => {
    setCameraSource(livePreview.current);
    return () => setCameraSource(null);
  }, []);

  useEffect(() => {
    setDisplayCountdown(phase === 'countdown' && count > 0 ? count : null);
  }, [phase, count]);

  useEffect(() => () => setDisplayCountdown(null), []);

  useEffect(() => {
    // This screen is mounted for every camera state, including sessions that were
    // restored from an older setup state. Keying the start off the mount rather
    // than off an exact state name means the lens opens no matter which state
    // brought the guest here. 'unknown' is the only value that means "not
    // streaming", so an in-progress countdown/capture is never interrupted.
    // Only auto-start once the booth config (which carries the saved camera
    // device id) has loaded. Starting earlier opened an empty device list,
    // landed on `unavailable` and never retried once the config arrived.
    if (camera.status === 'unknown' && store.config) {
      void camera.start();
    }
    // The heartbeat schema accepts ready/loading/error/denied/disconnected/
    // unknown; `unavailable` (no device selected) is reported as error so a
    // missing camera still shows up for the operator instead of a 400.
    api.heartbeat(camera.status === 'unavailable' ? 'error' : camera.status, 'ready');
  }, [camera.status, camera.start]);

  const isRetake = store.retakeIndex !== null;
  const targetRetakeIndex = store.retakeIndex;
  const total = store.layout?.photoCount ?? 0;
  const captured = store.photos.length;
  const getCaptureAspect = (index: number) => store.layout ? layoutCellAspect(store.layout, index) : 3 / 4;
  const captureAspect = getCaptureAspect(isRetake && targetRetakeIndex !== null ? targetRetakeIndex : captured);

  useEffect(() => {
    const video = camera.video.current;
    const canvas = livePreview.current;
    if (!video || !canvas) return;
    let frame = 0;
    const draw = () => {
      if (video.videoWidth && video.videoHeight) {
        const width = 1000;
        const height = Math.max(1, Math.round(width / captureAspect));
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }
        const sourceAspect = video.videoWidth / video.videoHeight;
        const crop = coverCrop(video.videoWidth, video.videoHeight, captureAspect);
        const context = canvas.getContext('2d');
        if (context) {
          context.save();
          context.clearRect(0, 0, width, height);
          if (store.mirror) {
            context.translate(width, 0);
            context.scale(-1, 1);
          }
          context.drawImage(video, crop.x, crop.y, crop.width, crop.height, 0, 0, width, height);
          context.restore();
        }
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [camera.status, captureAspect, store.mirror]);

  // Short-video recording composites the whole strip in real time on a
  // 540×1600 canvas: pre-painted background, rounded cells, the cell being
  // shot shown live and finished cells shown as stills. It is captured with
  // canvas.captureStream + MediaRecorder — sharp, no quantisation, no memory
  // spikes. Recording stops with a short tail after the last capture and the
  // Video recording samples the live preview per layout cell, then composites
  // one short video of the whole strip with every cell looping at once.
  // Sampling runs off the live-preview canvas (already mirrored and cropped),
  // in a window.setInterval while the shutter runs; encoding happens after the
  // last capture in the background. The recorder is a module singleton keyed
  // by session id, so retakes from the review screen keep the other cells.
  const startVideoCapture = () => {
    stopVideoSampler();
    const state = useBoothStore.getState();
    if (!state.videoEnabled || !state.session || !state.layout) {
      videoRecorder.current = null;
      return;
    }
    const recorder = sessionVideoRecorder(state.session.id, state.layout);
    if (isRetake) recorder.beginSlot(targetRetakeIndex ?? 0);
    else recorder.reset();
    videoRecorder.current = recorder;
    videoSampler.current = window.setInterval(() => {
      videoRecorder.current?.sample(livePreview.current);
    }, Math.floor(SAMPLE_INTERVAL_MS));
  };
  const pointVideoAt = (index: number) => {
    videoRecorder.current?.setActiveSlot(index);
  };
  const stopVideoSampler = () => {
    if (videoSampler.current !== null) {
      window.clearInterval(videoSampler.current);
      videoSampler.current = null;
    }
  };
  // Live recorder diagnostics shown under the toggle while a shoot runs.
  useEffect(() => {
    if (phase === 'idle' || !store.videoEnabled) {
      setRecDebug(null);
      return;
    }
    const tick = () => setRecDebug(videoRecorder.current?.debug() ?? null);
    tick();
    const id = window.setInterval(tick, 400);
    return () => window.clearInterval(id);
  }, [phase, store.videoEnabled]);

  // Stop the frame sampler on unmount, but keep the buffered frames so a
  // retake from the review screen can still re-composite the full strip.
  useEffect(() => stopVideoSampler, []);

  const shoot = async () => {
    if (lock.current || camera.status !== 'ready' || !store.layout || !store.session || !camera.video.current) return;
    lock.current = true;
    store.setBusy(true);
    store.setError(null);
    startVideoCapture();

    try {
      if (isRetake && targetRetakeIndex !== null) {
        // Single photo retake
        pointVideoAt(targetRetakeIndex);
        setPhase('countdown');
        for (let val = store.countdown; val > 0; val--) {
          setCount(val);
          void playCountdownTone(val, store.config?.sound ?? true);
          await wait(1000);
        }
        setCount(0);
        void playCountdownTone(0, store.config?.sound ?? true);
        await wait(300);

        setPhase('capturing');
        const video = camera.video.current;
        const blob = await captureFrame(video, store.mirror, store.lightingColor, captureAspect);
        const localBlobUrl = URL.createObjectURL(blob);

        setPhase('saving');

        const file = await api.uploadAsset(store.session, 'original', targetRetakeIndex, blob);
        const newPhoto: CapturedPhoto = {
          id: crypto.randomUUID(),
          index: targetRetakeIndex,
          localUrl: localBlobUrl,
          fileId: file.id,
          width: video.videoWidth,
          height: video.videoHeight
        };

        store.replacePhoto(targetRetakeIndex, newPhoto);

        setPhase('idle');
        const ok = store.transition('REVIEW');
        if (!ok) store.transition('PHOTO_REVIEW');
      } else {
        // Normal sequential shoot. Uploads run in the background while the next
        // countdown is already going, so the only unavoidable pause per photo is
        // the countdown itself; everything is awaited before Review so the
        // retake list always has its server file ids.
        const uploads: Promise<unknown>[] = [];
        const startIndex = store.photos.length;
        for (let index = startIndex; index < store.layout.photoCount; index++) {
          pointVideoAt(index);
          setPhase('countdown');
          for (let val = store.countdown; val > 0; val--) {
            setCount(val);
            void playCountdownTone(val, store.config?.sound ?? true);
            await wait(1000);
          }
          setCount(0);
          void playCountdownTone(0, store.config?.sound ?? true);
          await wait(100);

          setPhase('capturing');
          const video = camera.video.current;
          const blob = await captureFrame(video, store.mirror, store.lightingColor, getCaptureAspect(index));
          const localBlobUrl = URL.createObjectURL(blob);

          const photoIndex = index;
          uploads.push(
            api.uploadAsset(store.session, 'original', photoIndex, blob)
              .then(file => store.attachFileId(photoIndex, file.id))
          );
          store.addPhoto({
            id: crypto.randomUUID(),
            index,
            localUrl: localBlobUrl,
            width: video.videoWidth,
            height: video.videoHeight
          });
        }

        setPhase('saving');
        await Promise.all(uploads);

        setPhase('idle');
        // Initial sequential shoot finished: start review on Photo 1
        store.setSelectedReviewPhoto(store.photos[0]?.id ?? null);
        const ok = store.transition('REVIEW');
        if (!ok) store.transition('PHOTO_REVIEW');
      }
    } catch (error) {
      // An aborted shoot shouldn't ship a half-baked video — stop sampling,
      // and a retry starts from a clean capture.
      stopVideoSampler();
      videoRecorder.current?.reset();
      setPhase('idle');
      store.setError(error instanceof Error ? error.message : 'ไม่สามารถถ่ายภาพได้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      store.setBusy(false);
      lock.current = false;
    }
  };

  const handleCancelRetake = () => {
    store.setRetakeIndex(null);
    const ok = store.transition('REVIEW');
    if (!ok) store.transition('PHOTO_REVIEW');
  };

  // There is no setup screen behind the camera any more, so leaving it means
  // ending this session and returning to the kiosk home, not stepping back.
  const handleLeaveCamera = () => {
    if (store.photos.length > 0 && !window.confirm('ต้องการออกจากการถ่ายภาพรอบนี้หรือไม่? รูปภาพที่ถ่ายไว้จะยังคงถูกบันทึกไว้ในระบบ')) {
      return;
    }
    const ok = store.transition('HOME');
    if (!ok) store.transition('IDLE');
  };



  const cameraReady = camera.status === 'ready' && Boolean(camera.video.current?.videoWidth);

  const countdownPresets = (store.config?.countdown && store.config.countdown.length > 0)
    ? store.config.countdown
    : [7, 10, 15];

  useEffect(() => {
    if (countdownPresets.length > 0 && !countdownPresets.includes(store.countdown)) {
      const fallback = countdownPresets[0];
      if (fallback !== undefined) {
        store.setCountdown(fallback);
      }
    }
  }, [countdownPresets, store.countdown, store]);

  const currentSlotNumber = (isRetake && targetRetakeIndex !== null ? targetRetakeIndex : captured) + 1;
  const progressLabel = `รูปที่ ${currentSlotNumber}`;
  const busy = store.busy || phase !== 'idle';
  const activeSlot = isRetake && targetRetakeIndex !== null ? targetRetakeIndex : captured;

  return (
    <main className={`pb-page pb-camera${store.screenFlash ? ' pb-camera--screen-flash' : ''}`} aria-label="หน้าถ่ายภาพ">
      <BoothHeader
        title={isRetake ? `ถ่ายรูปที่ ${(targetRetakeIndex ?? 0) + 1} ใหม่` : 'ถ่าย'}
        step={1}
        actions={isRetake ? (
          <Btn variant="secondary" size="sm" onClick={handleCancelRetake} disabled={busy}>
            ยกเลิก
          </Btn>
        ) : (
          <Btn variant="secondary" size="sm" onClick={handleLeaveCamera} disabled={busy}>
            ออกจากรอบนี้
          </Btn>
        )}
      />

      <ErrorBanner message={store.error} onClose={() => store.setError(null)} />

      <div className="pb-camera__layout">
        <section className="pb-camera__viewfinder-section" aria-label="พรีวิวกล้องสด">
          <div
            className="pb-stage-frame"
            style={{ '--pb-capture-ratio': captureAspect } as CSSProperties}
          >
            <video
              ref={camera.video}
              autoPlay
              playsInline
              muted
              className={store.mirror ? 'mirrored' : ''}
              aria-hidden="true"
            />
            <canvas ref={livePreview} aria-label="ภาพกล้องที่ครอบตามกรอบแล้ว" />

            <div className="pb-viewfinder__badge" aria-hidden="true">
              <span>{progressLabel}</span>
            </div>

            {store.videoEnabled && phase !== 'idle' && (
              <div className="pb-recording-badge" aria-hidden="true">
                <span className="pb-viewfinder__badge-dot" /> กำลังบันทึก
              </div>
            )}

            {camera.status === 'loading' && (
              <div className="pb-stage-overlay">
                <div>
                  <div className="pb-stage-overlay__icon" aria-hidden="true">◌</div>
                  <strong>กำลังเปิดกล้อง…</strong>
                  <small>กรุณากดอนุญาตการใช้งานกล้องในเบราว์เซอร์</small>
                </div>
              </div>
            )}

            {!['unknown', 'loading', 'ready'].includes(camera.status) && (
              <div className="pb-stage-overlay">
                <div>
                  <div className="pb-stage-overlay__icon" aria-hidden="true">⚠</div>
                  <strong>โปรดติดต่อผู้ดูแล</strong>
                  {camera.error && (
                    <small style={{ display: 'block', maxWidth: 300, margin: '10px auto 0', lineHeight: 1.5 }}>
                      {camera.error}
                    </small>
                  )}
                  <div style={{ marginTop: 18 }}>
                    <Btn variant="primary" size="sm" onClick={() => void camera.start()}>
                      ลองอีกครั้ง
                    </Btn>
                  </div>
                </div>
              </div>
            )}

            {phase === 'countdown' && (
              <div className="pb-countdown" role="status" aria-live="assertive">
                {count > 0 && <strong key={count} className="pb-countdown__num">{count}</strong>}
              </div>
            )}

            {phase === 'capturing' && (
              <div className="pb-stage-overlay" role="status" aria-live="assertive">
                <div>
                  <Loader label="กำลังถ่ายภาพ…" />
                </div>
              </div>
            )}

            {phase === 'saving' && (
              <div className="pb-stage-overlay" role="status" aria-live="polite">
                <div>
                  <Loader label="กำลังบันทึกภาพ…" />
                </div>
              </div>
            )}
          </div>
        </section>

        {/* 4 Thumbnails horizontal row directly underneath the viewfinder */}
        <section className="pb-camera__thumbs-row" aria-label="รูปที่ถ่ายแล้ว">
          {Array.from({ length: total }, (_, idx) => {
            const photo = store.photos[idx];
            const isCurrent = idx === activeSlot && !busy;
            const isRetaking = isRetake && idx === targetRetakeIndex;
            const isDone = Boolean(photo) && !isRetaking;
            return (
              <div
                key={idx}
                className={`pb-thumb-card ${isCurrent ? 'is-current' : ''} ${isDone ? 'is-done' : ''} ${isRetaking ? 'is-retake' : ''}`}
                style={{ '--pb-slot-ratio': getCaptureAspect(idx) } as CSSProperties}
              >
                {photo ? (
                  <img src={photo.localUrl} alt={`ช็อตที่ ${idx + 1}`} />
                ) : (
                  <span className="pb-thumb-card__num">{String(idx + 1).padStart(2, '0')}</span>
                )}
                {isRetaking && (
                  <span className="pb-thumb-card__tag">ถ่ายใหม่</span>
                )}
                {isDone && <span className="pb-thumb-card__tag">✓</span>}
              </div>
            );
          })}
        </section>

        {/* Pre-shot controls & Shutter Bar */}
        <section className="pb-camera__bottom-bar" aria-label="ตัวควบคุมกล้อง">
          <div className="pb-camera__bottom-left">
            <div className="pb-control-group pb-control-group--countdown">
              <span className="pb-control-group__label">
                <ClockIcon /> นับถอยหลัง
              </span>
              <div className="pb-segmented" role="group" aria-label="เวลานับถอยหลัง">
                {countdownPresets.map(seconds => (
                  <button
                    key={seconds}
                    type="button"
                    className={store.countdown === seconds ? 'is-active' : ''}
                    onClick={() => store.setCountdown(seconds)}
                    disabled={busy}
                    aria-pressed={store.countdown === seconds}
                  >
                    {seconds} วิ
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="pb-camera__bottom-center">
            <div className="pb-shutter-wrap">
              {cameraReady && !busy && (
                <div className="pb-shutter-hints" aria-hidden="true">
                  <span className="pb-shutter-hint pb-shutter-hint--left">
                    <span>กดถ่ายตรงนี้</span>
                    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M5 12h14" />
                      <path d="m13 6 6 6-6 6" />
                    </svg>
                  </span>
                  <span className="pb-shutter-hint pb-shutter-hint--right">
                    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M19 12H5" />
                      <path d="m11 6-6 6 6 6" />
                    </svg>
                    <span>กดถ่ายตรงนี้</span>
                  </span>
                </div>
              )}
              <button
                type="button"
                className="pb-shutter"
                disabled={busy || !cameraReady}
                onClick={() => void shoot()}
                aria-label={isRetake ? `ถ่ายภาพที่ ${(targetRetakeIndex ?? 0) + 1} ใหม่` : `ถ่ายภาพที่ ${captured + 1}`}
                aria-busy={busy}
              />
            </div>
          </div>

          <div className="pb-camera__bottom-right">
            <div className="pb-control-group">
              <span className="pb-control-group__label">ตัวเลือกภาพ</span>
              <div className="pb-toggle-row">
                <button
                  type="button"
                  className={`pb-toggle ${store.mirror ? 'is-active' : ''}`}
                  onClick={() => store.setMirror(!store.mirror)}
                  aria-pressed={store.mirror}
                  disabled={busy}
                  title="สลับโหมดกระจกเงา"
                >
                  <MirrorIcon /> กระจกเงา
                </button>
                <button
                  type="button"
                  className={`pb-toggle ${store.screenFlash ? 'is-active' : ''}`}
                  onClick={() => store.setScreenFlash(!store.screenFlash)}
                  aria-pressed={store.screenFlash}
                  disabled={busy}
                  title="ใช้หน้าจอเป็นแฟลชสีขาว"
                >
                  <FlashIcon /> แฟลช
                </button>
              </div>
              {store.videoEnabled && phase !== 'idle' && recDebug && (
                <div className="pb-rec-diag" aria-hidden="true">
                  ● {recDebug.chunks} เฟรม
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
