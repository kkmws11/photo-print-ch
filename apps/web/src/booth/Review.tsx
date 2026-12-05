import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { deleteOriginal } from '../api';
import { preloadImage } from '../composition/render';
import { layoutCellAspect } from '../camera/crop';
import { useBoothStore } from './store';
import { BoothHeader, Btn, ErrorBanner, CloseIcon } from './ui';
import { BoothImageZoom } from './BoothImageZoom';

const ZoomIcon = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="11" cy="11" r="6.5" />
    <path d="m16 16 4 4M11 8.5v5M8.5 11h5" />
  </svg>
);

const RetakeIcon = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 9a8 8 0 0 1 13.5-3.5L20 8" />
    <path d="M20 4v4h-4" />
    <path d="M20 15a8 8 0 0 1-13.5 3.5L4 16" />
    <path d="M4 20v-4h4" />
  </svg>
);

const GridIcon = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="3" width="7" height="7" rx="1.5" />
    <rect x="14" y="3" width="7" height="7" rx="1.5" />
    <rect x="14" y="14" width="7" height="7" rx="1.5" />
    <rect x="3" y="14" width="7" height="7" rx="1.5" />
  </svg>
);

const ChevronLeftIcon = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m15 18-6-6 6-6" />
  </svg>
);

const ChevronRightIcon = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m9 18 6-6-6-6" />
  </svg>
);

export function Review() {
  const store = useBoothStore();
  const [status, setStatus] = useState<Record<string, 'loading' | 'ready' | 'error'>>({});
  const [zoomed, setZoomed] = useState(false);
  const [showAllModal, setShowAllModal] = useState(false);
  const [retakeTargetIndex, setRetakeTargetIndex] = useState<number | null>(null);
  const [showRetakeAllConfirm, setShowRetakeAllConfirm] = useState(false);

  const closeZoom = () => setZoomed(false);

  useEffect(() => {
    // If selected review photo is missing or no longer exists, default to first photo
    if (store.photos.length > 0) {
      const exists = store.selectedReviewPhotoId
        ? store.photos.some(p => p.id === store.selectedReviewPhotoId)
        : false;
      if (!exists && store.photos[0]) {
        store.setSelectedReviewPhoto(store.photos[0].id);
      }
    }
  }, []);

  useEffect(() => {
    let active = true;
    setStatus(Object.fromEntries(store.photos.map(p => [p.id, 'loading'])));
    for (const photo of store.photos) {
      void preloadImage(photo.localUrl)
        .then(() => {
          if (active) setStatus(cur => ({ ...cur, [photo.id]: 'ready' }));
        })
        .catch(() => {
          if (active) setStatus(cur => ({ ...cur, [photo.id]: 'error' }));
        });
    }
    return () => {
      active = false;
    };
  }, [store.photos]);

  const handleRequestRetakePhoto = (index: number) => {
    const photo = store.photos[index];
    if (!photo) return;
    if (store.retakenIndices.includes(index)) {
      return;
    }
    setRetakeTargetIndex(index);
  };

  const handleConfirmRetakePhoto = () => {
    if (retakeTargetIndex === null) return;
    const index = retakeTargetIndex;
    setRetakeTargetIndex(null);
    const photo = store.photos[index];
    if (!photo) return;
    store.setRetakeIndex(index);
    const ok = store.transition('SHOOTING');
    if (!ok) store.transition('CAMERA_READY');
  };

  const handleConfirmRetakeAll = async () => {
    setShowRetakeAllConfirm(false);
    const session = store.session;
    try {
      store.setBusy(true);
      if (session) {
        await Promise.all(
          store.photos.map(p => (p.fileId ? deleteOriginal(session, p.fileId) : Promise.resolve()))
        );
      }
      store.clearPhotos();
      store.setRetakeIndex(null);
      const ok = store.transition('SHOOTING');
      if (!ok) store.transition('CAMERA_READY');
    } catch (error) {
      store.setError(error instanceof Error ? error.message : 'ไม่สามารถเริ่มถ่ายใหม่ทั้งหมดได้ กรุณาลองอีกครั้ง');
    } finally {
      store.setBusy(false);
    }
  };

  const handleProceedToEdit = () => {
    const ok = store.transition('EDIT');
    if (!ok) store.transition('EDITING');
  };

  const total = store.layout?.photoCount ?? store.photos.length;
  const selectedPhoto = (store.selectedReviewPhotoId ? store.photos.find(p => p.id === store.selectedReviewPhotoId) : null) ?? store.photos[0] ?? null;
  const selectedIndex = selectedPhoto ? store.photos.indexOf(selectedPhoto) : 0;
  const selectedStatus = selectedPhoto ? status[selectedPhoto.id] ?? 'loading' : 'loading';

  const cellAspect = (index: number) =>
    store.layout
      ? layoutCellAspect(store.layout, index)
      : selectedPhoto?.width && selectedPhoto?.height
        ? selectedPhoto.width / selectedPhoto.height
        : 4 / 3;

  const handlePrev = () => {
    if (selectedIndex > 0) {
      const prevPhoto = store.photos[selectedIndex - 1];
      if (prevPhoto) store.setSelectedReviewPhoto(prevPhoto.id);
    }
  };

  const handleNext = () => {
    if (selectedIndex < store.photos.length - 1) {
      const nextPhoto = store.photos[selectedIndex + 1];
      if (nextPhoto) store.setSelectedReviewPhoto(nextPhoto.id);
    }
  };

  // Swipe & Drag Gesture navigation
  const dragStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const isDraggingRef = useRef(false);
  const lastWheelTimeRef = useRef(0);

  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button, a, input')) return;
    dragStartRef.current = { x: e.clientX, y: e.clientY, time: Date.now() };
    isDraggingRef.current = true;
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (!isDraggingRef.current || !dragStartRef.current) return;
    const deltaX = e.clientX - dragStartRef.current.x;
    const deltaY = e.clientY - dragStartRef.current.y;
    dragStartRef.current = null;
    isDraggingRef.current = false;

    // Minimum swipe threshold is 35px
    if (Math.abs(deltaX) > 35 && Math.abs(deltaX) > Math.abs(deltaY) * 1.1) {
      if (deltaX < 0) {
        handleNext();
      } else {
        handlePrev();
      }
    }
  };

  const onPointerCancel = () => {
    dragStartRef.current = null;
    isDraggingRef.current = false;
  };

  const onWheel = (e: React.WheelEvent) => {
    const now = Date.now();
    if (now - lastWheelTimeRef.current < 350) return;

    if (Math.abs(e.deltaX) > 20 || Math.abs(e.deltaY) > 30) {
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (delta > 0) {
        handleNext();
        lastWheelTimeRef.current = now;
      } else if (delta < 0) {
        handlePrev();
        lastWheelTimeRef.current = now;
      }
    }
  };

  // Keyboard navigation (ArrowLeft / ArrowRight)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (retakeTargetIndex !== null) {
          setRetakeTargetIndex(null);
          return;
        }
        if (showRetakeAllConfirm) {
          setShowRetakeAllConfirm(false);
          return;
        }
      }
      if (zoomed || showAllModal || retakeTargetIndex !== null || showRetakeAllConfirm) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedIndex, store.photos, zoomed, showAllModal, retakeTargetIndex, showRetakeAllConfirm]);

  return (
    <main className="pb-page pb-review" aria-label="หน้าตรวจรูป">
      <BoothHeader
        title="ตรวจรูป"
        step={2}
        actions={
          <Btn
            variant="secondary"
            size="sm"
            onClick={() => setShowAllModal(true)}
            aria-label="แสดงรูปทั้งหมด"
          >
            <GridIcon /> แสดงทุกรูป
          </Btn>
        }
      />

      <ErrorBanner message={store.error} onClose={() => store.setError(null)} />

      <div className="pb-review__body pb-review__body--coverflow">
        <section className="pb-review__stage" aria-label="แกลเลอรีรูปถ่าย">
          <div
            className="pb-coverflow"
            onPointerDown={onPointerDown}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerCancel}
            onWheel={onWheel}
          >
            {selectedIndex > 0 && (
              <button
                type="button"
                className="pb-coverflow__nav pb-coverflow__nav--prev"
                onClick={handlePrev}
                aria-label="ดูรูปก่อนหน้า"
              >
                <ChevronLeftIcon />
              </button>
            )}

            <div className="pb-coverflow__track">
              {store.photos.map((photo, index) => {
                const diff = index - selectedIndex;
                const isActive = diff === 0;
                const stateClass =
                  isActive ? 'is-active' :
                    diff === -1 ? 'is-prev' :
                      diff === 1 ? 'is-next' :
                        diff < -1 ? 'is-far-prev is-hidden' :
                          'is-far-next is-hidden';

                return (
                  <div
                    key={photo.id}
                    className={`pb-coverflow__card ${stateClass}`}
                    style={{ '--pb-slot-ratio': cellAspect(index) } as CSSProperties}
                    onClick={() => !isActive && store.setSelectedReviewPhoto(photo.id)}
                    aria-label={`รูปที่ ${index + 1}`}
                  >
                    <img src={photo.localUrl} alt={`รูปที่ ${index + 1}`} draggable={false} />

                    {isActive && (
                      <span className="pb-review__photo-badge">
                        รูปที่ {index + 1} จาก {total}
                        {store.retakenIndices.includes(index) && (
                          <span style={{ opacity: 0.75, marginLeft: 4 }}>• ถ่ายใหม่แล้ว</span>
                        )}
                      </span>
                    )}

                    {isActive && (
                      <div className="pb-review__center-actions">
                        <button
                          type="button"
                          className="pb-review__center-btn"
                          onClick={() => setZoomed(true)}
                          aria-label="ขยายเต็มจอ"
                        >
                          <ZoomIcon /> ขยาย
                        </button>
                        <button
                          type="button"
                          className={`pb-review__center-btn pb-review__center-btn--danger${store.retakenIndices.includes(selectedIndex) ? ' is-disabled' : ''}`}
                          onClick={() => handleRequestRetakePhoto(selectedIndex)}
                          disabled={store.busy || store.retakenIndices.includes(selectedIndex)}
                          aria-label={store.retakenIndices.includes(selectedIndex) ? 'ถ่ายใหม่ครบโควต้าแล้ว (1/1 ครั้ง)' : 'ถ่ายรูปนี้ใหม่'}
                          title={store.retakenIndices.includes(selectedIndex) ? 'ถ่ายใหม่ครบโควต้า 1 ครั้งแล้ว' : 'ถ่ายรูปนี้ใหม่ (จำกัด 1 ครั้ง)'}
                        >
                          <RetakeIcon /> {store.retakenIndices.includes(selectedIndex) ? 'ถ่ายใหม่แล้ว (1/1)' : 'ถ่ายใหม่'}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {selectedIndex < store.photos.length - 1 && (
              <button
                type="button"
                className="pb-coverflow__nav pb-coverflow__nav--next"
                onClick={handleNext}
                aria-label="ดูรูปถัดไป"
              >
                <ChevronRightIcon />
              </button>
            )}

            {/* Pagination Dots Indicator */}
            {store.photos.length > 1 && (
              <div className="pb-coverflow__dots" role="tablist" aria-label="ลำดับรูปภาพ">
                {store.photos.map((photo, index) => (
                  <button
                    key={photo.id}
                    type="button"
                    role="tab"
                    className={`pb-coverflow__dot ${index === selectedIndex ? 'is-active' : ''}`}
                    onClick={() => store.setSelectedReviewPhoto(photo.id)}
                    aria-label={`ไปที่รูปที่ ${index + 1}`}
                    aria-selected={index === selectedIndex}
                  />
                ))}
              </div>
            )}
          </div>
        </section>

        <footer className="pb-review__foot pb-review__foot--centered">
          <div className="pb-review__foot-center">
            <Btn variant="ghost" size="lg" onClick={() => setShowRetakeAllConfirm(true)} disabled={store.busy}>
              ถ่ายใหม่ทั้งหมด
            </Btn>
            <Btn
              type="button"
              variant="primary"
              size="lg"
              className="pb-btn--accent-next"
              onClick={handleProceedToEdit}
              disabled={store.busy || !store.photos.length}
            >
              ถัดไป →
            </Btn>
          </div>
        </footer>
      </div>

      {showAllModal && (
        <div
          className="pb-modal"
          role="dialog"
          aria-modal="true"
          aria-label="แสดงรูปทั้งหมด"
          onClick={() => setShowAllModal(false)}
        >
          <div className="pb-modal__header" onClick={e => e.stopPropagation()}>
            <div className="pb-modal__title">
              <strong>รูปทั้งหมด ({store.photos.length} รูป)</strong>
            </div>
            <button
              type="button"
              className="pb-modal__btn pb-modal__close"
              onClick={() => setShowAllModal(false)}
              aria-label="ปิดหน้ารูปทั้งหมด"
            >
              <CloseIcon size={18} />
            </button>
          </div>
          <div className="pb-review__grid-stage" onClick={e => e.stopPropagation()}>
            {store.photos.map((p, i) => (
              <div
                key={p.id}
                className={`pb-review__grid-card${p.id === selectedPhoto?.id ? ' is-active' : ''}`}
                style={{ '--pb-grid-card-aspect': cellAspect(i) } as CSSProperties}
                onClick={() => {
                  store.setSelectedReviewPhoto(p.id);
                  setShowAllModal(false);
                }}
              >
                <img src={p.localUrl} alt={`รูปที่ ${i + 1}`} />
                <span className="pb-review__grid-badge">
                  รูปที่ {i + 1}
                  {store.retakenIndices.includes(i) ? ' • ถ่ายใหม่แล้ว' : ''}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {zoomed && selectedPhoto && (
        <BoothImageZoom
          src={selectedPhoto.localUrl}
          alt={`ภาพที่ ${selectedIndex + 1}`}
          title={`ภาพที่ ${selectedIndex + 1}`}
          onClose={closeZoom}
        />
      )}

      {retakeTargetIndex !== null && (
        <div
          className="pb-dialog-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-retake-title"
          aria-describedby="confirm-retake-desc"
          onClick={e => {
            if (e.target === e.currentTarget && !store.busy) {
              setRetakeTargetIndex(null);
            }
          }}
        >
          <div className="pb-dialog-card" data-testid="confirm-retake-dialog">
            <h2 id="confirm-retake-title" className="pb-dialog__title">
              ต้องการถ่ายรูปนี้ใหม่ใช่หรือไม่
            </h2>

            <p id="confirm-retake-desc" className="pb-dialog__desc">
              ถ่ายใหม่ได้ 1 ครั้งต่อรูป เมื่อยืนยันแล้วจะไม่สามารถย้อนกลับได้
            </p>

            <div className="pb-dialog__actions">
              <Btn
                type="button"
                variant="secondary"
                size="lg"
                onClick={() => setRetakeTargetIndex(null)}
                disabled={store.busy}
                data-testid="confirm-retake-cancel"
              >
                ยกเลิก
              </Btn>
              <Btn
                type="button"
                variant="primary"
                size="lg"
                className="pb-dialog__confirm-btn"
                onClick={handleConfirmRetakePhoto}
                disabled={store.busy}
                data-testid="confirm-retake-confirm"
              >
                ถ่ายใหม่
              </Btn>
            </div>
          </div>
        </div>
      )}

      {showRetakeAllConfirm && (
        <div
          className="pb-dialog-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-retake-all-title"
          aria-describedby="confirm-retake-all-desc"
          onClick={e => {
            if (e.target === e.currentTarget && !store.busy) {
              setShowRetakeAllConfirm(false);
            }
          }}
        >
          <div className="pb-dialog-card" data-testid="confirm-retake-all-dialog">
            <div className="pb-dialog__kicker">RETAKE ALL</div>
            <h2 id="confirm-retake-all-title" className="pb-dialog__title">
              ต้องการถ่ายภาพใหม่ทั้งหมดหรือไม่?
            </h2>

            <p id="confirm-retake-all-desc" className="pb-dialog__desc">
              ระบบจะลบรูปชุดนี้ทั้งหมดและเริ่มถ่ายใหม่ตั้งแต่ภาพแรก
            </p>

            <div className="pb-dialog__actions">
              <Btn
                type="button"
                variant="secondary"
                size="lg"
                onClick={() => setShowRetakeAllConfirm(false)}
                disabled={store.busy}
                data-testid="confirm-retake-all-cancel"
              >
                ยกเลิก
              </Btn>
              <Btn
                type="button"
                variant="primary"
                size="lg"
                className="pb-dialog__confirm-btn"
                onClick={() => void handleConfirmRetakeAll()}
                disabled={store.busy}
                data-testid="confirm-retake-all-confirm"
              >
                ถ่ายใหม่ทั้งหมด
              </Btn>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
