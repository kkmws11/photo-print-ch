import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { CloseIcon } from './ui';

interface BoothImageZoomProps {
  src: string;
  alt: string;
  title: ReactNode;
  onClose: () => void;
  hint?: string;
}

const DEFAULT_HINT = 'แตะ 2 ครั้งหรือใช้ 2 นิ้วซูม · ลากเพื่อเลื่อนดู · แตะ ✕ เพื่อปิด';

const clampScale = (value: number) => Math.min(5, Math.max(1, Math.round(value * 100) / 100));

/**
 * Shared immersive image viewer for every booth screen.
 *
 * Pointer Events are deliberate here: a mouse drag, a touch drag and an
 * Apple Pencil all produce the same gesture stream, while the wheel listener
 * covers desktop zooming and two-finger pinch covers touchscreens.
 */
export function BoothImageZoom({
  src,
  alt,
  title,
  onClose,
  hint = DEFAULT_HINT
}: BoothImageZoomProps) {
  const [zoomScale, setZoomScale] = useState(1);
  const [zoomOffset, setZoomOffset] = useState({ x: 0, y: 0 });
  const zoomScaleRef = useRef(1);
  const dragRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<{ dist: number; scale: number } | null>(null);
  const zoomStageRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const onCloseRef = useRef(onClose);
  const lastTapRef = useRef<number>(0);
  const touchStartPosRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Keep the zoomed image covering the stage so panning can never drag the
  // photo past its edges and expose empty space (the "line" on the far side).
  const clampOffset = (offset: { x: number; y: number }, scale: number) => {
    const stage = zoomStageRef.current;
    const img = imgRef.current;
    if (!stage || !img) return offset;
    const maxX = Math.max(0, (img.offsetWidth * scale - stage.clientWidth) / 2);
    const maxY = Math.max(0, (img.offsetHeight * scale - stage.clientHeight) / 2);
    return {
      x: Math.min(maxX, Math.max(-maxX, offset.x)),
      y: Math.min(maxY, Math.max(-maxY, offset.y))
    };
  };

  const setZoom = (next: number) => {
    const clamped = clampScale(next);
    zoomScaleRef.current = clamped;
    setZoomScale(clamped);
    setZoomOffset(prev => (clamped === 1 ? { x: 0, y: 0 } : clampOffset(prev, clamped)));
  };

  const resetZoom = () => {
    zoomScaleRef.current = 1;
    setZoomScale(1);
    setZoomOffset({ x: 0, y: 0 });
    dragRef.current = null;
    pinchRef.current = null;
    pointersRef.current.clear();
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current();
      if (event.key === '+' || event.key === '=') setZoom(zoomScaleRef.current + 0.25);
      if (event.key === '-' || event.key === '_') setZoom(zoomScaleRef.current - 0.25);
      if (event.key === '0') resetZoom();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const element = zoomStageRef.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const delta = event.deltaY < 0 ? 0.2 : -0.2;
      setZoom(zoomScaleRef.current + delta);
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    const onResize = () => {
      setZoomOffset(prev => clampOffset(prev, zoomScaleRef.current));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    try {
      (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
    } catch {
      /* ignore if pointer capture not supported */
    }

    if (pointersRef.current.size === 2) {
      const [first, second] = Array.from(pointersRef.current.values());
      if (first && second) {
        pinchRef.current = {
          dist: Math.hypot(first.x - second.x, first.y - second.y),
          scale: zoomScaleRef.current
        };
      }
      dragRef.current = null;
      return;
    }

    touchStartPosRef.current = { x: event.clientX, y: event.clientY };

    if (zoomScaleRef.current > 1) {
      dragRef.current = { x: event.clientX, y: event.clientY, ox: zoomOffset.x, oy: zoomOffset.y };
    }
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(event.pointerId)) return;
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (pointersRef.current.size === 2 && pinchRef.current) {
      const [first, second] = Array.from(pointersRef.current.values());
      if (first && second) {
        const dist = Math.hypot(first.x - second.x, first.y - second.y);
        const ratio = pinchRef.current.dist ? dist / pinchRef.current.dist : 1;
        setZoom(pinchRef.current.scale * ratio);
      }
      return;
    }

    if (!dragRef.current || zoomScaleRef.current <= 1) return;
    setZoomOffset(clampOffset({
      x: dragRef.current.ox + (event.clientX - dragRef.current.x),
      y: dragRef.current.oy + (event.clientY - dragRef.current.y)
    }, zoomScaleRef.current));
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(event.pointerId);

    // If pinch finished and 1 finger remains, seamlessly switch to dragging
    if (pointersRef.current.size === 1) {
      const remaining = Array.from(pointersRef.current.values())[0];
      if (remaining && zoomScaleRef.current > 1) {
        dragRef.current = { x: remaining.x, y: remaining.y, ox: zoomOffset.x, oy: zoomOffset.y };
      }
      pinchRef.current = null;
      return;
    }

    if (pointersRef.current.size === 0) {
      dragRef.current = null;
      pinchRef.current = null;

      // Handle touch double-tap detection for instantaneous responsiveness
      const now = Date.now();
      const timeDiff = now - lastTapRef.current;
      const start = touchStartPosRef.current;
      const moveDist = start ? Math.hypot(event.clientX - start.x, event.clientY - start.y) : 0;

      if (timeDiff > 0 && timeDiff < 320 && moveDist < 15) {
        lastTapRef.current = 0;
        setZoom(zoomScaleRef.current > 1.2 ? 1 : 2);
      } else {
        lastTapRef.current = now;
      }
    }
  };

  return (
    <div role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : 'ดูภาพขนาดใหญ่'} className="pb-modal" onClick={() => onCloseRef.current()}>
      <div className="pb-modal__header" onClick={event => event.stopPropagation()}>
        <div className="pb-modal__title">
          <strong>{title}</strong>
        </div>
        <div className="pb-modal__ctrls">
          <button type="button" className="pb-modal__btn" onClick={() => setZoom(zoomScaleRef.current - 0.25)} aria-label="ซูมออก">
            −
          </button>
          <button type="button" className="pb-modal__btn" onClick={resetZoom} aria-label="รีเซ็ตการซูม">
            {Math.round(zoomScale * 100)}%
          </button>
          <button type="button" className="pb-modal__btn" onClick={() => setZoom(zoomScaleRef.current + 0.25)} aria-label="ซูมเข้า">
            +
          </button>
          <button type="button" className="pb-modal__btn pb-modal__close" onClick={() => onCloseRef.current()} aria-label="ปิดภาพขยาย">
            <CloseIcon size={18} />
          </button>
        </div>
      </div>

      <div
        ref={zoomStageRef}
        className="pb-modal__stage"
        onClick={event => event.stopPropagation()}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={() => setZoom(zoomScaleRef.current > 1 ? 1 : 2)}
        style={{ cursor: zoomScale > 1 ? 'grab' : 'zoom-in', touchAction: 'none' }}
      >
        <img
          ref={imgRef}
          src={src}
          alt={alt}
          draggable={false}
          onLoad={() => setZoomOffset(prev => clampOffset(prev, zoomScaleRef.current))}
          className="pb-modal__img"
          style={{
            transform: `translate(${zoomOffset.x}px, ${zoomOffset.y}px) scale(${zoomScale})`,
            transition: dragRef.current ? 'none' : 'transform 0.12s ease-out'
          }}
        />
      </div>

      <div className="pb-modal__hint" onClick={event => event.stopPropagation()}>
        {hint}
      </div>
    </div>
  );
}
