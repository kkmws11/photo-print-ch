import { useRef } from 'react';
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react';
import { useBoothStore } from '../booth/store';
import { MAX_STICKER_SIZE, MIN_STICKER_SIZE, type PlacedSticker } from './stickers';

/**
 * Canva-style direct manipulation for the selected sticker: a bounding box
 * with four corner handles that scale it (drag toward the middle to shrink,
 * away to grow, centre stays put) and a rotator knob above the top edge.
 *
 * The box lives in the preview frame's coordinate space and follows the
 * sticker on every store update, so it re-renders for free during a drag.
 * Live gestures update the sticker with history off; once the gesture has
 * really started it records one history snapshot, so a single undo restores
 * the whole gesture instead of its last step.
 */

type GestureKind = 'resize' | 'rotate';

interface Gesture {
  kind: GestureKind;
  pointerId: number;
  /** Sticker centre in container pixels - the pivot both gestures orbit. */
  centerX: number;
  centerY: number;
  startDistance: number;
  startSize: number;
  /** Sticker rotation when the gesture began. */
  startRotation: number;
  /** Pointer angle at the previous move event, for continuous rotation. */
  lastAngle: number;
  /** Signed rotation accumulated since the gesture began, in degrees. */
  rotationSoFar: number;
  /** Absolute rotation travelled, used to tell a drag from a tap. */
  rotationTravel: number;
  historyRecorded: boolean;
}

const SNAP_STEP = 15;
const SNAP_TOLERANCE_DEG = 4;
const MOVE_THRESHOLD_PX = 3;
const MOVE_THRESHOLD_DEG = 2;

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

/** Wrap any angle into (-180, 180] so rotation never drifts to ±1000°. */
const wrapDegrees = (degrees: number): number => ((degrees % 360) + 540) % 360 - 180;

interface StickerSelectionProps {
  sticker: PlacedSticker;
  /** On-screen size of the preview frame, in CSS pixels. */
  box: { width: number; height: number };
  /** The element the box is positioned inside; pointer maths run against it. */
  containerRef: RefObject<HTMLDivElement | null>;
}

export function StickerSelection({ sticker, box, containerRef }: StickerSelectionProps) {
  const updateSticker = useBoothStore(state => state.updateSticker);
  const recordStickerHistory = useBoothStore(state => state.recordStickerHistory);
  const duplicateSticker = useBoothStore(state => state.duplicateSticker);
  const removeSticker = useBoothStore(state => state.removeSticker);
  const setSelectedSticker = useBoothStore(state => state.setSelectedSticker);
  const gestureRef = useRef<Gesture | null>(null);

  const beginGesture = (event: ReactPointerEvent<HTMLElement>, kind: GestureKind) => {
    const container = containerRef.current;
    if (!container) return;
    event.preventDefault();
    const rect = container.getBoundingClientRect();
    const centerX = sticker.x * rect.width;
    const centerY = sticker.y * rect.height;
    const dx = event.clientX - rect.left - centerX;
    const dy = event.clientY - rect.top - centerY;
    const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    gestureRef.current = {
      kind,
      pointerId: event.pointerId,
      centerX,
      centerY,
      startDistance: Math.hypot(dx, dy),
      startSize: sticker.size,
      startRotation: sticker.rotation,
      lastAngle: angle,
      rotationSoFar: 0,
      rotationTravel: 0,
      historyRecorded: false
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const moveGesture = (event: ReactPointerEvent<HTMLElement>) => {
    const gesture = gestureRef.current;
    const container = containerRef.current;
    if (!gesture || !container || gesture.pointerId !== event.pointerId) return;
    const rect = container.getBoundingClientRect();
    const dx = event.clientX - rect.left - gesture.centerX;
    const dy = event.clientY - rect.top - gesture.centerY;
    const distance = Math.hypot(dx, dy);

    if (gesture.kind === 'resize') {
      // Scale around the centre: the handle's distance from the centre grew
      // (or shrank) by this ratio, and the sticker is square, so one number
      // drives both axes at any rotation.
      if (!gesture.historyRecorded) {
        if (Math.abs(distance - gesture.startDistance) < MOVE_THRESHOLD_PX) return;
        gesture.historyRecorded = true;
        recordStickerHistory();
      }
      if (gesture.startDistance < 10 || distance < 10) return;
      const size = clamp(gesture.startSize * (distance / gesture.startDistance), MIN_STICKER_SIZE, MAX_STICKER_SIZE);
      updateSticker(sticker.instanceId, { size }, false);
      return;
    }

    // Rotation accumulates the per-event angle delta, so dragging past the
    // ±180° wrap keeps turning smoothly instead of snapping around.
    const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    const delta = wrapDegrees(angle - gesture.lastAngle);
    gesture.lastAngle = angle;
    gesture.rotationSoFar += delta;
    gesture.rotationTravel += Math.abs(delta);
    if (!gesture.historyRecorded) {
      if (gesture.rotationTravel < MOVE_THRESHOLD_DEG) return;
      gesture.historyRecorded = true;
      recordStickerHistory();
    }
    let rotation = gesture.startRotation + gesture.rotationSoFar;
    // Canva snaps to common angles when the pointer comes close to one.
    const snapped = Math.round(rotation / SNAP_STEP) * SNAP_STEP;
    if (Math.abs(rotation - snapped) < SNAP_TOLERANCE_DEG) rotation = snapped;
    updateSticker(sticker.instanceId, { rotation: wrapDegrees(rotation) }, false);
  };

  const endGesture = (event: ReactPointerEvent<HTMLElement>) => {
    if (gestureRef.current?.pointerId === event.pointerId) gestureRef.current = null;
  };

  const handleProps = {
    onPointerMove: moveGesture,
    onPointerUp: endGesture,
    onPointerCancel: endGesture
  };

  const cx = sticker.x * box.width;
  const cy = sticker.y * box.height;
  const side = sticker.size * box.width;

  return (
    <div
      className="pb-editor__sticker-box"
      style={{
        left: cx,
        top: cy,
        width: side,
        height: side,
        transform: `translate(-50%, -50%) rotate(${sticker.rotation}deg)`
      }}
      role="group"
      aria-label="กรอบปรับขนาดสติกเกอร์"
    >
      <span className="pb-editor__sticker-box-outline" aria-hidden="true" />
      <span className="pb-editor__sticker-box-stem" aria-hidden="true" />
      {/* Small tap-only actions parked just outside the corners. Resize and
          rotate stay on the drag handles; the glyphs counter-rotate so they
          stay upright when the sticker itself is tilted. */}
      <button
        type="button"
        className="pb-editor__sticker-box-action pb-editor__sticker-box-action--tl"
        aria-label="เสร็จการปรับสติกเกอร์"
        title="เสร็จ"
        onClick={() => setSelectedSticker(null)}
      >
        <span style={{ transform: `rotate(${-sticker.rotation}deg)` }}>✓</span>
      </button>
      <button
        type="button"
        className="pb-editor__sticker-box-action pb-editor__sticker-box-action--tr pb-editor__sticker-box-action--danger"
        aria-label="ลบสติกเกอร์นี้"
        title="ลบ"
        onClick={() => removeSticker(sticker.instanceId)}
      >
        <span style={{ transform: `rotate(${-sticker.rotation}deg)` }}>🗑</span>
      </button>
      <button
        type="button"
        className="pb-editor__sticker-box-action pb-editor__sticker-box-action--br"
        aria-label="คัดลอกสติกเกอร์"
        title="คัดลอก"
        onClick={() => duplicateSticker(sticker.instanceId)}
      >
        <span style={{ transform: `rotate(${-sticker.rotation}deg)` }}>⧉</span>
      </button>
      <button
        type="button"
        className="pb-editor__sticker-box-action pb-editor__sticker-box-action--bl"
        aria-label="พลิกสติกเกอร์แนวนอน"
        aria-pressed={sticker.flip}
        title="พลิก"
        onClick={() => updateSticker(sticker.instanceId, { flip: !sticker.flip })}
      >
        <span style={{ transform: `rotate(${-sticker.rotation}deg)` }}>⇋</span>
      </button>
      <button
        type="button"
        className="pb-editor__sticker-box-rotate"
        aria-label="ลากจุดนี้เพื่อหมุนสติกเกอร์"
        title="ลากเพื่อหมุน"
        onPointerDown={event => beginGesture(event, 'rotate')}
        {...handleProps}
      />
      {([
        ['nw', 'บนซ้าย'],
        ['ne', 'บนขวา'],
        ['se', 'ล่างขวา'],
        ['sw', 'ล่างซ้าย']
      ] as const).map(([corner, label]) => (
        <button
          key={corner}
          type="button"
          className={`pb-editor__sticker-box-handle pb-editor__sticker-box-handle--${corner}`}
          aria-label={`ลากมุม${label}เพื่อปรับขนาดสติกเกอร์`}
          title="ลากเพื่อขยาย/ย่อ"
          onPointerDown={event => beginGesture(event, 'resize')}
          {...handleProps}
        />
      ))}
    </div>
  );
}