import { coverCrop, layoutCellAspect } from './crop';
import { drawBackground, loadStickerImages, paintStickers, preloadImage } from '../composition/render';
import type { LayoutDefinition } from '@photo-booth/shared';
import type { PlacedSticker } from '../editor/stickers';

/** Output width of the strip video. Sharp on phones, small enough for the share ZIP. */
export const STRIP_VIDEO_WIDTH = 540;
/** Width of each recorded cell; composited into the strip at 540px wide. */
export const VIDEO_CELL_WIDTH = 252;
/** Frame rate of both sampling and playback — 24 fps standard smooth real-time video. */
export const COMPOSITE_FPS = 24;
/** Total duration of the recorded video in seconds. */
export const VIDEO_DURATION_SECONDS = 6;
/** Sampling interval matching the 24 fps frame rate (~41.67ms). */
export const SAMPLE_INTERVAL_MS = 1000 / COMPOSITE_FPS;
/** Exactly 6 seconds of booth recording at 24 fps (144 frames). */
export const MAX_SLOT_FRAMES = COMPOSITE_FPS * VIDEO_DURATION_SECONDS;
export const MIN_SLOT_FRAMES = 2;
const VIDEO_BITS_PER_SECOND = 4_000_000;

/**
 * Pick the best supported container/codec. Pure so the unit tests can drive it
 * with a fake `MediaRecorder.isTypeSupported`. Returns null when the browser
 * cannot record at all — callers treat that as "no video", never an error.
 */
export const chooseVideoMimeType = (
  isTypeSupported: (type: string) => boolean
): string | null => {
  const candidates = [
    'video/mp4;codecs=avc1.42E01E',
    'video/mp4',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm'
  ];
  return candidates.find(isTypeSupported) ?? null;
};

/** Dimensions of a recorded cell for a given cell aspect. */
export const cellVideoDimensions = (aspect: number) => {
  const safe = Number.isFinite(aspect) && aspect > 0 ? aspect : 4 / 3;
  return { width: VIDEO_CELL_WIDTH, height: Math.max(1, Math.round(VIDEO_CELL_WIDTH / safe)) };
};

/**
 * Plan the timeline of the composite video. Every cell loops over its own
 * frames, and the longest cell sets the total length. Pure and unit-testable.
 */
export const stripTimeline = (slotFrameCounts: readonly number[]) => {
  const filled = slotFrameCounts.map(count => Math.max(0, count));
  const max = Math.max(0, ...filled);
  return {
    steps: max,
    /** Frame index for cell `slot` at time `t`, or -1 when the cell is empty. */
    frameAt: (slot: number, t: number) => {
      const count = filled[slot] ?? 0;
      return count > 0 ? t % count : -1;
    }
  };
};

/**
 * Square clip path. The uploadable overlay frames have square windows, so
 * every photo the booth paints - print, share, GIF, video - is clipped to
 * sharp corners too. (This used to round them; the corners left translucent
 * wedges of sheet colour inside square frame windows.)
 */
export const roundedRect = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  _r: number
) => {
  ctx.beginPath();
  ctx.rect(x, y, w, h);
};

interface SlotBuffer {
  width: number;
  height: number;
  frames: Uint8ClampedArray[];
  /** Lazily created on first composite so recording never touches the DOM. */
  canvas?: HTMLCanvasElement | null;
  ctx?: CanvasRenderingContext2D | null;
}

/**
 * Records each layout cell separately while the shutter runs, then composites
 * them into one short video of the whole strip with **all cells animating at
 * once** — not the record-order playback (cell 1 plays, then cell 2 appears,
 * …), which is what a plain screen recording produces.
 *
 * Frames are sampled from the live-preview canvas (already mirror+crop
 * adjusted) at ~10 fps and then the strip is rendered offline at COMPOSITE_FPS
 * while MediaRecorder captures it. The recorder is a module singleton keyed by
 * session id, so a retake from the review screen only re-records the retaken
 * cell and keeps the rest.
 */
export class StripVideoRecorder {
  private readonly slots: SlotBuffer[];
  private readonly layout: LayoutDefinition;
  private activeSlot = 0;
  private lastSampleAt = Number.NEGATIVE_INFINITY;
  private dropped = 0;
  private scratchCanvas: HTMLCanvasElement | null = null;
  private scratchCtx: CanvasRenderingContext2D | null = null;
  /** Human-readable reason the last decode failed (shown to the operator). */
  lastError: string | null = null;

  /** `layout` provides both the slots and the exact cell geometry for compositing. */
  constructor(layout: LayoutDefinition) {
    this.layout = layout;
    const aspects = layout.cells.map((_, index) => layoutCellAspect(layout, index));
    this.slots = aspects.map(aspect => {
      const { width, height } = cellVideoDimensions(aspect);
      return { width, height, frames: [] };
    });
  }

  get slotCount(): number {
    return this.slots.length;
  }

  get frameCounts(): number[] {
    return this.slots.map(slot => slot.frames.length);
  }

  get droppedFrames(): number {
    return this.dropped;
  }

  /** Sample bookkeeping for the debug chip. */
  debug(): { mime: string | null; chunks: number; bytes: number; state: string | null } {
    return {
      mime: null,
      chunks: this.slots.reduce((sum, slot) => sum + slot.frames.length, 0),
      bytes: 0,
      state: 'sampling'
    };
  }

  /** Point the sampler at a cell. */
  setActiveSlot(index: number): void {
    const target = Math.max(0, Math.min(this.slots.length - 1, Math.floor(index)));
    if (target !== this.activeSlot) {
      this.activeSlot = target;
      this.lastSampleAt = Number.NEGATIVE_INFINITY;
    }
  }

  /** Drop a cell's frames — called when the guest retakes that photo. */
  beginSlot(index: number): void {
    const slot = this.slots[index];
    if (!slot) return;
    slot.frames = [];
    this.activeSlot = index;
    this.lastSampleAt = Number.NEGATIVE_INFINITY;
  }

  /** Throttled copy of the source canvas into the active cell. */
  sample(source: HTMLCanvasElement | null, now: number = Date.now()): boolean {
    if (!source || !source.width || !source.height) return false;
    if (now - this.lastSampleAt < SAMPLE_INTERVAL_MS - 2) return false;
    this.lastSampleAt = now;

    const slot = this.slots[this.activeSlot];
    if (!slot) return false;
    if (slot.frames.length >= MAX_SLOT_FRAMES) {
      slot.frames.shift();
      this.dropped += 1;
    }
    if (typeof document === 'undefined') return false;

    const canvas = (this.scratchCanvas ??= document.createElement('canvas'));
    if (canvas.width !== slot.width || canvas.height !== slot.height) {
      canvas.width = slot.width;
      canvas.height = slot.height;
    }
    const context = (this.scratchCtx ??= canvas.getContext('2d', { willReadFrequently: true }));
    if (!context) return false;

    const crop = coverCrop(source.width, source.height, slot.width / slot.height);
    context.clearRect(0, 0, slot.width, slot.height);
    context.drawImage(source, crop.x, crop.y, crop.width, crop.height, 0, 0, slot.width, slot.height);
    const image = context.getImageData(0, 0, slot.width, slot.height);
    slot.frames.push(new Uint8ClampedArray(image.data));
    return true;
  }

  /**
   * Composite every cell into a strip-shaped animated video with all cells
   * looping at once, then return the encoded blob — null when too little was
   * captured or the browser cannot record.
   */
  async stopAndEncode(
    background: string,
    overlay?: {
      src: string;
      cells: { x: number; y: number; width: number; height: number }[] | null;
    },
    stickers: readonly PlacedSticker[] = []
  ): Promise<Blob | null> {
    this.lastError = null;
    if (typeof document === 'undefined') {
      this.lastError = 'ไม่มี DOM';
      return Promise.resolve(null);
    }
    if (typeof MediaRecorder === 'undefined') {
      this.lastError = 'ไม่พบ MediaRecorder (browser ไม่รองรับการบันทึก)';
      return Promise.resolve(null);
    }
    const mimeType = chooseVideoMimeType(type => MediaRecorder.isTypeSupported(type));
    if (!mimeType) {
      this.lastError = 'ไม่พบ codec ที่รองรับ (webm / vp8 / vp9 / mp4)';
      return Promise.resolve(null);
    }

    const plan = stripTimeline(this.slots.map(slot => slot.frames.length));
    if (plan.steps < MIN_SLOT_FRAMES) {
      this.lastError = 'เก็บเฟรมไม่พอ';
      return Promise.resolve(null);
    }

    const scale = STRIP_VIDEO_WIDTH / this.layout.width;
    const outWidth = Math.max(1, Math.round(this.layout.width * scale));
    const outHeight = Math.max(1, Math.round(this.layout.height * scale));
    const out = document.createElement('canvas');
    out.width = outWidth;
    out.height = outHeight;
    if (typeof (out as HTMLCanvasElement & { captureStream?: unknown }).captureStream !== 'function') {
      this.lastError = 'เบราว์เซอร์นี้ไม่รองรับการบันทึกวิดีโอ (canvas captureStream) — อัปเดต Safari เป็นเวอร์ชันล่าสุด หรือใช้ Chrome แทน';
      return Promise.resolve(null);
    }
    const ctx = out.getContext('2d');
    if (!ctx) {
      this.lastError = 'canvas ใช้ไม่ได้';
      return Promise.resolve(null);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // Pre-paint the background once — it never changes during the loop.
    const bg = document.createElement('canvas');
    bg.width = outWidth;
    bg.height = outHeight;
    const bctx = bg.getContext('2d');
    if (bctx) drawBackground(bctx, outWidth, outHeight, scale, background);

    const layout = this.layout;

    // The admin overlay frame, when the guest picked one: photos are drawn
    // into the frame's windows (the same geometry the printout uses) and the
    // artwork is stretched over the finished strip — exactly like the print.
    // The slideshow GIF deliberately stays frame-less.
    const overlayImage = overlay?.src ? await preloadImage(overlay.src).catch(() => null) : null;
    const overlayCells = overlay?.cells && overlay.cells.length > 0 ? overlay.cells : null;
    // Stickers are baked into every frame, on top of the overlay artwork -
    // the same layer order as renderComposition().
    const stickerImages = stickers.length ? await loadStickerImages(stickers) : [];

    return new Promise<Blob | null>(resolve => {
      // Safari/canvas histories: `captureStream(0)` only emits frames we push
      // via `track.requestFrame()`. If that track does not support requestFrame
      // (older iPads), nothing is ever captured and the recorder hangs forever.
      // Fall back to an uncapped stream, where every paint is captured instead.
      let stream: MediaStream;
      try {
        stream = out.captureStream(0);
        const track = stream.getVideoTracks()[0] as
          | (MediaStreamTrack & { requestFrame?: () => void })
          | undefined;
        if (!track) {
          this.lastError = 'canvas stream ไม่ทำงาน';
          resolve(null);
          return;
        }
        if (typeof track.requestFrame !== 'function') {
          // No manual frame pump available: capture every painted frame.
          stream = out.captureStream();
        }
      } catch (error) {
        this.lastError = error instanceof Error ? error.message : 'canvas stream ไม่ทำงาน';
        resolve(null);
        return;
      }
      const track = stream.getVideoTracks()[0] as
        | (MediaStreamTrack & { requestFrame?: () => void })
        | undefined;
      const manualFrames = typeof track?.requestFrame === 'function';
      const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: VIDEO_BITS_PER_SECOND });
      const chunks: Blob[] = [];
      recorder.addEventListener('dataavailable', event => {
        if (event.data && event.data.size) chunks.push(event.data);
      });
      recorder.addEventListener('error', event => {
        const failed = (event as ErrorEvent).error;
        this.lastError = failed instanceof Error ? failed.message : 'MediaRecorder เข้ารหัสวิดีโอไม่สำเร็จ';
        resolve(null);
      });
      recorder.addEventListener('stop', () => {
        const blob = chunks.length ? new Blob(chunks, { type: mimeType }) : null;
        // A recorder that never received a frame produces a header-only stub.
        if (blob && blob.size < 1024) {
          this.lastError = 'เบราว์เซอร์บันทึกเฟรมวิดีโอไม่ได้ (ไฟล์เปล่า/0 bytes)';
          resolve(null);
          return;
        }
        resolve(blob);
      });
      recorder.start(100);

      const frameDelay = 1000 / COMPOSITE_FPS;
      let t = 0;
      const startTime = performance.now();
      const step = () => {
       try {
        ctx.drawImage(bg, 0, 0);
        const cellSet = overlayCells ?? layout.cells;
        for (let i = 0; i < this.slots.length; i++) {
          const cell = cellSet[i];
          const slot = this.slots[i];
          if (!cell || !slot) continue;
          const index = plan.frameAt(i, t);
          if (index < 0) continue;
          const x = cell.x * outWidth;
          const y = cell.y * outHeight;
          const w = cell.width * outWidth;
          const h = cell.height * outHeight;
          const frame = slot.frames[index]!;

          const scratch = slot.canvas ??= document.createElement('canvas');
          scratch.width = slot.width;
          scratch.height = slot.height;
          const scratchCtx = (slot.ctx ??= scratch.getContext('2d'));
          if (!scratchCtx) continue;
          scratchCtx.putImageData(new ImageData(frame as Uint8ClampedArray<ArrayBuffer>, slot.width, slot.height), 0, 0);

          ctx.save();
          roundedRect(ctx, x, y, w, h, 0);
          ctx.clip();
          // Slot frames are pre-cropped to the base cell aspect; re-crop to
          // the target aspect so an overlay frame's windows fill perfectly.
          const crop = overlayCells ? coverCrop(slot.width, slot.height, w / h) : null;
          if (crop) {
            ctx.drawImage(scratch, crop.x, crop.y, crop.width, crop.height, x, y, w, h);
          } else {
            ctx.drawImage(scratch, x, y, w, h);
          }
          ctx.restore();
          if (layout.border && !overlayImage) {
            ctx.save();
            ctx.strokeStyle = 'rgba(255,255,255,.9)';
            ctx.lineWidth = Math.max(1, layout.border * scale);
            ctx.strokeRect(x, y, w, h);
            ctx.restore();
          }
        }
        // The artwork goes last, stretched to the video exactly like the
        // print stretches it to the sheet.
        if (overlayImage) {
          ctx.drawImage(overlayImage, 0, 0, outWidth, outHeight);
        }
        if (stickerImages.length) {
          paintStickers(ctx, outWidth, outHeight, stickerImages);
        }
        if (manualFrames) track.requestFrame?.();
        t += 1;
        if (t >= plan.steps) {
          recorder.stop();
          return;
        }
        const nextTime = startTime + (t * frameDelay);
        const delay = Math.max(0, nextTime - performance.now());
        window.setTimeout(step, delay);
       } catch (error) {
        this.lastError = error instanceof Error ? error.message : 'เข้ารหัสวิดีโอไม่ได้';
        try { recorder.stop(); } catch { /* recorder already stopped */ }
        resolve(null);
       }
      };
      step();
    });
  }

  /** Drop the frame buffers — used when a new session starts. */
  reset(): void {
    for (const slot of this.slots) {
      slot.frames = [];
      slot.canvas = null;
      slot.ctx = null;
    }
    this.dropped = 0;
    this.activeSlot = 0;
    this.lastSampleAt = Number.NEGATIVE_INFINITY;
  }
}

/**
 * One recorder per session, shared across camera-screen remounts. A new
 * session gets a clean recorder; retakes keep the other cells' frames and
 * replace only the video file at the end. Keyed by session id so the camera
 * screen can remount freely.
 */
let sessionRecorder: { sessionId: string; recorder: StripVideoRecorder } | null = null;

export const sessionVideoRecorder = (
  sessionId: string,
  layout: LayoutDefinition
): StripVideoRecorder => {
  if (sessionRecorder?.sessionId !== sessionId) {
    sessionRecorder?.recorder.reset();
    sessionRecorder = { sessionId, recorder: new StripVideoRecorder(layout) };
  }
  return sessionRecorder.recorder;
};
