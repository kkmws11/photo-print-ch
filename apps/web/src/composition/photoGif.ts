import { GIFEncoder, applyPalette, quantize } from 'gifenc';
import { coverCrop } from '../camera/crop';
import type { LayoutDefinition } from '@photo-booth/shared';
import { chooseVideoMimeType } from '../camera/stripVideo';

/** Bounds for the photo-slideshow GIF. */
export const PHOTO_GIF_WIDTH = 480;
export const PHOTO_GIF_HEIGHT = 360;
export const PHOTO_GIF_DELAY_MS = 800;

export interface SlideshowPhoto {
  index: number;
  localUrl: string;
}

const preloadImage = (url: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => {
      if (image.naturalWidth > 0) resolve(image);
      else reject(new Error('A captured photo failed to decode.'));
    };
    image.onerror = () => reject(new Error('A captured photo failed to load.'));
    image.src = url;
  });

/**
 * Builds a high-fidelity slideshow video (WebM/MP4) concatenating the captured
 * still photos in sequence, repeating for 2 complete cycles (ซ้ำ 2 รอบ).
 * Bare, full-bleed photos — no card, no padded frame ("วิดีโอเปล่า").
 * Uses MediaRecorder with 24-bit TrueColor to avoid GIF 256-color palette banding.
 */
export const buildPhotoSlideshowVideo = async (
  photos: readonly SlideshowPhoto[],
  layout?: LayoutDefinition | null,
  durationPerPhotoMs: number = 800,
  repeatCycles: number = 2
): Promise<Blob | null> => {
  if (typeof document === 'undefined') return null;
  if (typeof MediaRecorder === 'undefined') return null;

  const mimeType = chooseVideoMimeType(type => MediaRecorder.isTypeSupported(type));
  if (!mimeType) return null;

  const ordered = [...photos].sort((a, b) => a.index - b.index);
  if (ordered.length === 0) return null;

  const images = await Promise.all(ordered.map(photo => preloadImage(photo.localUrl).catch(() => null)));
  const usable = images.filter((image): image is HTMLImageElement => image !== null);
  if (usable.length === 0) return null;

  const first = usable[0]!;
  const firstAspect = first.naturalWidth && first.naturalHeight
    ? first.naturalWidth / first.naturalHeight
    : 4 / 3;

  const cellAspect = layout?.cells[0] && layout.width && layout.height
    ? (layout.cells[0].width * layout.width) / (layout.cells[0].height * layout.height)
    : firstAspect;

  // Bare slideshow — no card, no border, no padded frame. The video is just
  // the full-bleed photos in sequence ("วิดีโอเปล่า").
  const outWidth = 720;
  let photoW = outWidth;
  if (photoW % 2 !== 0) photoW -= 1;
  let photoH = Math.round(photoW / cellAspect);
  if (photoH % 2 !== 0) photoH += 1;
  const outHeight = photoH;

  const photoX = 0;
  const photoY = 0;

  const canvas = document.createElement('canvas');
  canvas.width = outWidth;
  canvas.height = outHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const FPS = 24;
  const framesPerPhoto = Math.max(1, Math.round((durationPerPhotoMs / 1000) * FPS));
  const totalSteps = usable.length * repeatCycles * framesPerPhoto;
  const frameDelay = 1000 / FPS;

  return new Promise<Blob | null>(resolve => {
    // Same Safari history as the strip video: manual frame mode needs
    // track.requestFrame(), otherwise fall back to an uncapped stream.
    if (typeof (canvas as HTMLCanvasElement & { captureStream?: unknown }).captureStream !== 'function') {
      resolve(null);
      return;
    }
    let stream: MediaStream;
    try {
      stream = canvas.captureStream(0);
      const probe = stream.getVideoTracks()[0] as
        | (MediaStreamTrack & { requestFrame?: () => void })
        | undefined;
      if (probe && typeof probe.requestFrame !== 'function') {
        stream = canvas.captureStream();
      }
    } catch {
      resolve(null);
      return;
    }
    const track = stream.getVideoTracks()[0] as (MediaStreamTrack & { requestFrame?: () => void }) | undefined;
    if (!track) {
      resolve(null);
      return;
    }
    const manualFrames = typeof track.requestFrame === 'function';

    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 4_000_000 });
    const chunks: Blob[] = [];
    recorder.addEventListener('dataavailable', event => {
      if (event.data && event.data.size) chunks.push(event.data);
    });
    recorder.addEventListener('error', () => resolve(null));
    recorder.addEventListener('stop', () => {
      const blob = chunks.length ? new Blob(chunks, { type: mimeType }) : null;
      resolve(blob && blob.size >= 1024 ? blob : null);
    });
    recorder.start(100);

    let currentStep = 0;
    const startTime = performance.now();

    const step = () => {
     try {
      const photoIndex = Math.floor(currentStep / framesPerPhoto) % usable.length;
      const img = usable[photoIndex]!;

      // Full-bleed photo — no card, no border, no pad, just the image.
      const crop = coverCrop(img.naturalWidth, img.naturalHeight, photoW / photoH);
      ctx.drawImage(img, crop.x, crop.y, crop.width, crop.height, photoX, photoY, photoW, photoH);

      if (manualFrames) track.requestFrame?.();
      currentStep += 1;

      if (currentStep >= totalSteps) {
        recorder.stop();
        return;
      }

      const nextTime = startTime + (currentStep * frameDelay);
      const delay = Math.max(0, nextTime - performance.now());
      window.setTimeout(step, delay);
     } catch {
      // A decode/encode hiccup must not hang the promise forever — treat it as
      // "no video" and let the caller fall back to the GIF builder.
      try { recorder.stop(); } catch { /* already stopped */ }
      resolve(null);
     }
    };

    step();
  });
};

/**
 * High-level slideshow creator: prefers modern 24-bit TrueColor video repeated 2 times,
 * falling back to GIF only if the browser has no MediaRecorder support.
 */
export const buildPhotoSlideshow = async (
  photos: readonly SlideshowPhoto[],
  layout?: LayoutDefinition | null
): Promise<Blob | null> => {
  const videoBlob = await buildPhotoSlideshowVideo(photos, layout);
  if (videoBlob) return videoBlob;
  return buildPhotoSlideshowGif(photos);
};

/**
 * Build the "slideshow" GIF from the *captured stills*, looping through them
 * in order (1 → 2 → 3 → 4 → 1 → …). This is explicitly not a recording of the
 * countdown: each photo is drawn at full size for a beat each. Encoded
 * entirely client-side with `gifenc` — no server, no native dependencies.
 */
export const buildPhotoSlideshowGif = async (
  photos: readonly SlideshowPhoto[],
  delayMs: number = PHOTO_GIF_DELAY_MS
): Promise<Blob | null> => {
  if (typeof document === 'undefined') return null;
  const ordered = [...photos].sort((a, b) => a.index - b.index);
  if (ordered.length === 0) return null;

  const images = await Promise.all(ordered.map(photo => preloadImage(photo.localUrl).catch(() => null)));
  const usable = images.filter((image): image is HTMLImageElement => image !== null);
  if (usable.length === 0) return null;

  const canvas = document.createElement('canvas');
  canvas.width = PHOTO_GIF_WIDTH;
  canvas.height = PHOTO_GIF_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const encoder = GIFEncoder();
  let wrote = 0;
  for (let i = 0; i < usable.length; i++) {
    const image = usable[i]!;
    // Clear for each photo and draw it cover-cropped to the cell aspect.
    ctx.clearRect(0, 0, PHOTO_GIF_WIDTH, PHOTO_GIF_HEIGHT);
    const crop = coverCrop(image.naturalWidth, image.naturalHeight, PHOTO_GIF_WIDTH / PHOTO_GIF_HEIGHT);
    ctx.drawImage(image, crop.x, crop.y, crop.width, crop.height, 0, 0, PHOTO_GIF_WIDTH, PHOTO_GIF_HEIGHT);

    const frame = ctx.getImageData(0, 0, PHOTO_GIF_WIDTH, PHOTO_GIF_HEIGHT).data;
    const palette = quantize(frame, 256);
    const indexed = applyPalette(frame, palette);
    encoder.writeFrame(indexed, PHOTO_GIF_WIDTH, PHOTO_GIF_HEIGHT, { palette, delay: delayMs });
    wrote += 1;
  }
  if (wrote === 0) return null;
  encoder.finish();
  const bytes = encoder.bytes();
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return new Blob([buffer], { type: 'image/gif' });
};
