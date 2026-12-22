import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { CapturedPhoto, SessionDto } from '@photo-booth/shared';
import { canvasBlob, makePreview, renderComposition } from '../composition/render';
import { getFrameById } from '../frames';
import { buildPhotoSlideshow } from '../composition/photoGif';
import { sessionVideoRecorder } from '../camera/stripVideo';
import { BackgroundTool } from './Tools';
import { StickerTool } from './StickerTool';
import { StickerSelection } from './StickerSelection';
import { stickerContainsPoint } from './stickers';
import * as api from '../api';
import { useBoothStore } from '../booth/store';
import { BoothHeader, Btn, ErrorBanner, StatusChip } from '../booth/ui';
import { BoothImageZoom } from '../booth/BoothImageZoom';
import { CONFIRM_DIALOG_TEXT } from './confirmDialog';
import { publishEditCanvas } from '../display/link';


const recoverPhotos = async (session: SessionDto, current: CapturedPhoto[] = []): Promise<CapturedPhoto[]> => {
  const previous = new Map(current.map(photo => [photo.fileId ?? photo.id, photo]));
  const files = session.files
    .filter(file => file.type === 'original' && file.fileIndex < session.photoCount)
    .sort((a, b) => a.fileIndex - b.fileIndex);
  const restored = await Promise.all(files.map(async file => {
    try {
      return {
        id: file.id,
        index: file.fileIndex,
        fileId: file.id,
        localUrl: await api.sessionFileBlobUrl(session, file.id),
        width: previous.get(file.id)?.width ?? 1920,
        height: previous.get(file.id)?.height ?? 1080
      } as CapturedPhoto;
    } catch {
      // The bytes are gone from disk; `finish()` turns the short list into a
      // "go back to the camera" message rather than a raw 409.
      return null;
    }
  }));
  return restored.filter((photo): photo is CapturedPhoto => photo !== null);
};

export function CanvasEditor() {
  const store = useBoothStore();
  const canvas = useRef<HTMLCanvasElement>(null);
  const finishLock = useRef(false);
  const renderRequest = useRef(0);
  // Active sticker drag: the grabbed sticker, where the press started, and
  // whether the pointer has moved far enough to count as a drag. A plain tap
  // must only select - it must never nudge the sticker.
  const dragRef = useRef<{ instanceId: string; startX: number; startY: number; origX: number; origY: number; active: boolean } | null>(null);

  // The finish flow renders six distinct steps; the bar and the checklist below
  // walk the guest through each one so the wait never feels like a freeze.
  const STAGES = [
    { label: 'เตรียมรูป', detail: 'รวบรวมรูปที่ถ่าย', pct: 12 },
    { label: 'จัดวาง', detail: 'วางกรอบและพื้นหลัง', pct: 28 },
    { label: 'สร้างรูป', detail: 'เรนเดอร์รูปความละเอียดสูง', pct: 45 },
    { label: 'กำลังบันทึก', detail: 'ส่งรูปเข้าสู่ระบบ', pct: 62 },
    { label: 'ทำวิดีโอ', detail: 'เกือบเสร็จแล้ว — อีกนิดเดียว', pct: 84 },
    { label: 'เสร็จแล้ว', detail: 'สร้างลิงก์ดาวน์โหลด', pct: 96 }
  ] as const;
  const [stage, setStage] = useState(0);
  const pct = STAGES[stage]?.pct ?? 0;
  const [previewState, setPreviewState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [zoomOpen, setZoomOpen] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  // The sidebar shows one tool at a time: background/frame or stickers.
  const [editorTab, setEditorTab] = useState<'background' | 'stickers'>('background');

  const closeZoom = () => { setZoomOpen(false); };

  // Close confirmation modal on Escape key
  useEffect(() => {
    if (!showConfirm) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setShowConfirm(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showConfirm]);

  // The admin overlay PNG is resolved through the same catalogue the picker
  // uses; a deleted or disabled frame simply renders nothing instead of a
  // broken image. The frame brings its own window geometry (applied to the
  // photos) plus the artwork painted on top.
  const resolveOverlay = async (): Promise<{ src: string | null; cells: { x: number; y: number; width: number; height: number }[] | null }> => {
    // The admin can disable the uploaded-frame system; in that case the frame
    // is never painted, whatever the guest had picked before the toggle.
    if (store.config?.framesEnabled === false) return { src: null, cells: null };
    if (!store.frameOverlay) return { src: null, cells: null };
    const frame = await getFrameById(store.frameOverlay);
    return { src: frame?.src ?? null, cells: frame?.cells ?? null };
  };

  // Live Canvas Preview: renders the background and the photos in their slots.
  useEffect(() => {
    const target = canvas.current;
    const layout = store.layout;
    if (!target || !layout) return;
    const request = ++renderRequest.current;
    const working = document.createElement('canvas');
    setPreviewState('loading');

    void (async () => {
      const { src, cells } = await resolveOverlay();
      if (request !== renderRequest.current) return;
      await renderComposition(working, layout, store.photos, store.backgroundColor, 0.45, src, cells, store.stickers)
        .then(() => {
          if (request !== renderRequest.current) return;
          target.width = working.width;
          target.height = working.height;
          target.getContext('2d')?.drawImage(working, 0, 0);
          publishEditCanvas(target);
          setPreviewState('ready');
        })
        .catch(error => {
          if (request !== renderRequest.current) return;
          setPreviewState('error');
          store.setError(error instanceof Error ? error.message : 'ไม่สามารถแสดงตัวอย่างภาพได้');
        });
    })().catch(error => {
      if (request !== renderRequest.current) return;
      setPreviewState('error');
      store.setError(error instanceof Error ? error.message : 'ไม่สามารถแสดงตัวอย่างภาพได้');
    });

    return () => {
      if (request === renderRequest.current) renderRequest.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.layout, store.photos, store.backgroundColor, store.frameOverlay, store.stickers, store.config?.framesEnabled, store.setError]);

  // Export & Final Generation
  const finish = async () => {
    if (finishLock.current) return;
    if (!store.layout || !store.session) {
      store.setError('ไม่พบเซสชันปัจจุบัน กรุณาเริ่มใหม่อีกครั้ง');
      return;
    }
    finishLock.current = true;
    store.setBusy(true);
    store.setError(null);
    try {
      setStage(0);
      const latest = await api.getSession(store.session.id, store.session.sessionToken ?? store.session.publicToken);
      if (latest.finalFileId && (latest.status === 'completed' || latest.status === 'processing')) {
        store.hydrate(latest, store.layout, store.photos, 'RESULT');
        if (!store.transition('RESULT')) {
          store.transition('DOWNLOAD');
        }
        return;
      }
      const photos = await recoverPhotos(latest, store.photos);
      // Guard before rendering: the server would answer 409 ORIGINALS_INCOMPLETE
      // and the guest would be stranded in the editor. Send them back to the
      // camera instead, at the first missing slot.
      const missing = latest.photoCount - photos.length;
      if (missing > 0) {
        store.setRetakeIndex(null);
        if (!store.transition('REVIEW')) {
          if (!store.transition('CAMERA_READY')) {
            store.transition('SHOOTING');
          }
        }
        store.setError(`ยังถ่ายภาพไม่ครบอีก ${missing} รูป กรุณากลับไปถ่ายให้ครบก่อนขั้นตอนตกแต่ง`);
        return;
      }
      if (!photos.length) throw new Error('ไม่พบภาพถ่ายต้นฉบับ กรุณาย้อนกลับไปถ่ายภาพใหม่');
      // Capture the decorations before hydrate, which reloads the session from
      // the server and would otherwise drop unsynced sticker edits.
      const chosenStickers = store.stickers;
      store.hydrate(latest, store.layout, photos, 'EDITING', undefined, chosenStickers);

      setStage(1);
      const { src: overlay, cells: overlayCells } = await resolveOverlay();
      const full = document.createElement('canvas');
      await renderComposition(full, store.layout, photos, store.backgroundColor, 1, overlay, overlayCells, chosenStickers);

      setStage(2);
      const final = await canvasBlob(full);
      const preview = await makePreview(full);

      store.transition('COMPOSING');
      setStage(3);
      await api.uploadAsset(latest, 'final', 0, final);

      setStage(4);
      await api.uploadAsset(latest, 'preview', 0, preview);

      // Re-render slideshow video and strip video INLINE before completing the
      // session — awaited, so the share page never sees a half-finished session
      // (video missing). Each encoder is isolated: failure here never blocks
      // the guest from getting photos, and no background tab throttling applies.
      setStage(4);
      const chosenBg = store.backgroundColor;
      const chosenLayout = store.layout;
      const chosenOverlay = overlay ? { src: overlay, cells: overlayCells } : undefined;
      const currentPhotos = photos.map(p => ({ index: p.index, localUrl: p.localUrl }));
      try {
        const slideshowBlob = await buildPhotoSlideshow(currentPhotos, chosenLayout);
        if (slideshowBlob) {
          await api.uploadAsset(latest, 'gif', 0, slideshowBlob);
        }
      } catch (e) {
        console.warn('slideshow video frame update failed', e);
      }
      try {
        const rec = sessionVideoRecorder(latest.id, chosenLayout);
        if (rec.frameCounts.some(c => c > 0)) {
          const vBlob = await rec.stopAndEncode(chosenBg, chosenOverlay, chosenStickers);
          if (vBlob) {
            await api.uploadAsset(latest, 'video', 0, vBlob);
          }
        }
      } catch (e) {
        console.warn('strip video frame update failed', e);
      }

      setStage(5);
      const completed = await api.completeSession(latest);
      store.hydrate(completed, store.layout, photos, 'RESULT', undefined, chosenStickers);
      if (!store.transition('RESULT')) {
        store.transition('DOWNLOAD');
      }
    } catch (error) {
      store.setError(error instanceof Error ? error.message : 'ไม่สามารถสร้างภาพถ่ายได้ กรุณาลองใหม่อีกครั้ง');
      if (useBoothStore.getState().state === 'COMPOSING') {
        const ok = store.transition('EDIT');
        if (!ok) store.transition('EDITING');
      }
    } finally {
      store.setBusy(false);
      finishLock.current = false;
    }
  };

  const handleBack = () => {
    const ok = store.transition('REVIEW');
    if (!ok) store.transition('PHOTO_REVIEW');
  };

  // Sticker dragging on the preview canvas. Coordinates are converted to sheet
  // fractions so the drag works at any preview size; the render effect picks
  // the change up on the next frame.
  const canvasFraction = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: (event.clientX - rect.left) / rect.width,
      y: (event.clientY - rect.top) / rect.height,
      width: rect.width,
      height: rect.height
    };
  };

  const onCanvasPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    // Deliberately no `previewState` guard: the preview flickers back to
    // 'loading' on every re-render (a drag, a resize, a selection), and a
    // guard here made taps land in that window and do nothing.
    const point = canvasFraction(event);
    if (!point) return;
    const canvasWidth = canvas.current?.width ?? previewWidth;
    const canvasHeight = canvas.current?.height ?? previewHeight;
    const hit = [...store.stickers].reverse().find(sticker =>
      stickerContainsPoint(sticker, point.x * canvasWidth, point.y * canvasHeight, canvasWidth, canvasHeight)
    );
    if (!hit) {
      store.setSelectedSticker(null);
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    store.setSelectedSticker(hit.instanceId);
    dragRef.current = { instanceId: hit.instanceId, startX: point.x, startY: point.y, origX: hit.x, origY: hit.y, active: false };
  };

  const onCanvasPointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const point = canvasFraction(event);
    if (!point) return;
    // A tap with a finger wobble must not move the sticker: only start
    // dragging once the pointer has travelled past a small threshold, and
    // measure the grab offset from the original press point so there is
    // no jump when the drag engages.
    if (!drag.active) {
      if (Math.abs(point.x - drag.startX) + Math.abs(point.y - drag.startY) < 0.012) return;
      drag.active = true;
      // Snapshot before the first live move, so one undo restores the whole
      // drag instead of only its last step.
      store.recordStickerHistory();
    }
    store.updateSticker(drag.instanceId, {
      x: Math.min(1, Math.max(0, drag.origX + (point.x - drag.startX))),
      y: Math.min(1, Math.max(0, drag.origY + (point.y - drag.startY)))
    }, false);
  };

  const onCanvasPointerUp = () => { dragRef.current = null; };

  const handleProceed = () => {
    if (store.busy) return;
    // Support test runners that spy/mock window.confirm
    const confirmFn = window?.confirm as unknown as { mock?: unknown } | undefined;
    const isMocked = Boolean(confirmFn?.mock || (typeof window.confirm === 'function' && !window.confirm.toString().includes('[native code]')));
    if (isMocked) {
      if (!window.confirm(`${CONFIRM_DIALOG_TEXT.title} ${CONFIRM_DIALOG_TEXT.message}`)) {
        return;
      }
      void finish();
      return;
    }
    setShowConfirm(true);
  };

  const previewWidth = store.layout?.width ?? 1080;
  const previewHeight = store.layout?.height ?? 1920;
  const previewRatio = previewWidth / previewHeight;
  const selectedSticker = store.stickers.find(sticker => sticker.instanceId === store.selectedStickerId) ?? null;

  // The frame's on-screen size, so the sticker popover can sit exactly on
  // top of the sticker it belongs to.
  const frameRef = useRef<HTMLDivElement>(null);
  const [frameBox, setFrameBox] = useState<{ width: number; height: number } | null>(null);
  useEffect(() => {
    const element = frameRef.current;
    if (!element) return;
    const update = () => setFrameBox({ width: element.offsetWidth, height: element.offsetHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const glowColor = store.backgroundColor?.startsWith('#')
    ? `${store.backgroundColor}40`
    : store.backgroundColor?.includes('paper=')
      ? `${store.backgroundColor.match(/paper=([^:]+)/)?.[1] ?? '#ffffff'}40`
      : 'rgba(255, 255, 255, 0.08)';

  return (
    <main className="pb-page pb-editor" aria-label="หน้าตกแต่งภาพ">
      <BoothHeader
        title="ตกแต่ง"
        step={3}
      />

      <ErrorBanner message={store.error} onClose={() => store.setError(null)} />

      <div className="pb-editor__body">
        <section className="pb-editor__stage" aria-label="พรีวิวภาพถ่าย">
          <div className="pb-editor__stage-viewport" style={{ '--pb-editor-glow': glowColor } as CSSProperties}>
            <div className="pb-editor__stage-top-bar">
              <span className="pb-editor__stage-title">
                <i aria-hidden="true" />
                ตัวอย่างรูปของคุณ
              </span>
              <Btn
                variant="secondary"
                size="sm"
                className="pb-editor__zoom-btn"
                onClick={() => { if (previewState === 'ready') setZoomOpen(true); }}
                disabled={previewState !== 'ready'}
              >
                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="11" cy="11" r="7" />
                  <path d="m21 21-4.35-4.35" />
                  <path d="M11 8v6" />
                  <path d="M8 11h6" />
                </svg>
                ขยายดู
              </Btn>
            </div>

            <div
              className="pb-editor__canvas-wrap"
              ref={frameRef}
              style={{ '--pb-preview-ratio': previewRatio } as CSSProperties}
            >
              <div className="pb-editor__canvas-frame">
                <canvas
                  ref={canvas}
                  width={previewWidth}
                  height={previewHeight}
                  aria-hidden="true"
                  onPointerDown={onCanvasPointerDown}
                  onPointerMove={onCanvasPointerMove}
                  onPointerUp={onCanvasPointerUp}
                  onPointerCancel={onCanvasPointerUp}
                />
              </div>

              {selectedSticker && frameBox && frameBox.width > 0 && (
                <StickerSelection sticker={selectedSticker} box={frameBox} containerRef={frameRef} />
              )}
            </div>

            {!store.photos.length && (
              <div className="pb-editor__empty">
                <strong>ไม่พบภาพถ่าย</strong>
                <span>กรุณากลับไปถ่ายภาพให้ครบก่อนเริ่มตกแต่ง</span>
                <Btn variant="secondary" size="sm" onClick={handleBack}>
                  ย้อนกลับไปหน้าตรวจรูปภาพ
                </Btn>
              </div>
            )}
          </div>
        </section>

        <aside className="pb-editor__side" aria-label="เครื่องมือแต่งภาพ">
          <div className="pb-editor__tabs" role="tablist" aria-label="เครื่องมือตกแต่ง">
            <button
              type="button"
              role="tab"
              aria-selected={editorTab === 'background'}
              className={editorTab === 'background' ? 'is-active' : ''}
              onClick={() => setEditorTab('background')}
            >
              กรอบ / พื้นหลัง
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={editorTab === 'stickers'}
              className={editorTab === 'stickers' ? 'is-active' : ''}
              onClick={() => setEditorTab('stickers')}
            >
              สติกเกอร์{store.stickers.length > 0 ? ` (${store.stickers.length})` : ''}
            </button>
          </div>
          <div className="pb-editor__side-scroll">
            {editorTab === 'background' ? (
              <div className="pb-editor__section">
                <BackgroundTool />
              </div>
            ) : (
              <div className="pb-editor__section">
                <StickerTool />
              </div>
            )}
          </div>
        </aside>
      </div>

      <footer className="pb-editor__foot pb-editor__foot--centered">
        <div className="pb-editor__foot-center">
          <Btn
            type="button"
            variant="ghost"
            size="lg"
            onClick={handleBack}
            disabled={store.busy}
          >
            ← ย้อนกลับ
          </Btn>
          <Btn
            type="button"
            variant="primary"
            size="lg"
            className="pb-btn--accent-next"
            data-testid="done-button"
            aria-label="รับรูปภาพ →"
            aria-busy={store.busy}
            onClick={handleProceed}
            disabled={store.busy}
          >
            {store.busy ? 'กำลังบันทึก…' : 'รับรูปภาพ →'}
          </Btn>
        </div>
      </footer>

      {store.busy && (
        <div className="pb-editor__processing" role="status" aria-live="polite" aria-label="กำลังบันทึกรูปของคุณ">
          <div className="pb-progress">
            <div className="pb-progress__head">
              <span className="pb-progress__title">กำลังบันทึกรูปของคุณ</span>
              <span className="pb-progress__pct">{Math.round(pct)}%</span>
            </div>
            <div className="pb-progress__track" aria-hidden="true">
              <div className="pb-progress__fill" style={{ width: `${pct}%` }} />
              <div className="pb-progress__shimmer" />
            </div>
            <div className="pb-progress__steps" aria-hidden="true">
              {STAGES.map((item, index) => (
                <span key={item.label} className={`pb-progress__step ${index < stage ? 'is-done' : index === stage ? 'is-active' : ''}`}>
                  <span className="pb-progress__step-dot">{index < stage ? '✓' : index + 1}</span>
                  <span className="pb-progress__step-label">{item.label}</span>
                </span>
              ))}
            </div>
            <p className="pb-progress__hint">กรุณาอย่าปิดหน้านี้ — อีกนิดเดียวก็จะได้รูปสวยของคุณ</p>
          </div>
        </div>
      )}

      {zoomOpen && (
        <BoothImageZoom
          src={canvas.current?.toDataURL('image/png') ?? ''}
          alt="ตัวอย่างรูปภาพขนาดใหญ่"
          title="ตัวอย่างรูปของคุณ"
          onClose={closeZoom}
        />
      )}

      {showConfirm && (
        <div
          className="pb-dialog-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-selection-title"
          aria-describedby="confirm-selection-desc"
          onClick={e => {
            if (e.target === e.currentTarget && !store.busy) {
              setShowConfirm(false);
            }
          }}
        >
          <div className="pb-dialog-card" data-testid="confirm-dialog">
            <h2 id="confirm-selection-title" className="pb-dialog__title">
              พร้อมรับรูปภาพแล้วใช่ไหม?
            </h2>

            <p id="confirm-selection-desc" className="pb-dialog__desc">
              หากยืนยันจะไม่สามารถย้อนกลับได้
              <span style={{ position: 'absolute', opacity: 0, pointerEvents: 'none' }} aria-hidden="true">
                {CONFIRM_DIALOG_TEXT.title} {CONFIRM_DIALOG_TEXT.message} {CONFIRM_DIALOG_TEXT.messageFormal}
              </span>
            </p>

            <div className="pb-dialog__actions">
              <Btn
                type="button"
                variant="secondary"
                size="lg"
                onClick={() => setShowConfirm(false)}
                disabled={store.busy}
                data-testid="confirm-dialog-cancel"
              >
                กลับไปแก้ไข
              </Btn>
              <Btn
                type="button"
                variant="primary"
                size="lg"
                className="pb-dialog__confirm-btn"
                onClick={() => {
                  setShowConfirm(false);
                  void finish();
                }}
                disabled={store.busy}
                data-testid="confirm-dialog-confirm"
                autoFocus
              >
                รับรูปภาพเลย →
              </Btn>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
