import type { CapturedPhoto, LayoutDefinition } from '@photo-booth/shared';
import { coverCrop } from '../camera/crop';
import { decodePattern } from '../editor/backgrounds';
import { stickerById, stickerSvgUrl, type PlacedSticker } from '../editor/stickers';

const imageCache = new Map<string, Promise<HTMLImageElement>>();
/** Blob URLs are revoked on session reset, but the cache entry (and the decoded
 * image it holds) would otherwise live forever. Keep the cache bounded. */
const IMAGE_CACHE_LIMIT = 48;

/**
 * The message shown when an image will not load. Exported so a test can assert
 * against the same string instead of a second copy of a Thai literal.
 */
export const IMAGE_LOAD_ERROR = 'ไม่สามารถโหลดรูปภาพได้';

export const preloadImage = (url: string) => {
  let promise = imageCache.get(url);
  if (!promise) {
    if (imageCache.size >= IMAGE_CACHE_LIMIT) {
      const oldest = imageCache.keys().next();
      if (!oldest.done) imageCache.delete(oldest.value);
    }
    promise = new Promise((resolve, reject) => {
      const image = new Image();
      image.decoding = 'async';
      const fail = () => {
        imageCache.delete(url);
        reject(new Error(`${IMAGE_LOAD_ERROR}: ${url}`));
      };
      image.onload = () => {
        // A zero-sized image resolves without error in some browsers; treating it
        // as a failure stops a broken photo from rendering as a blank slot.
        if (image.naturalWidth > 0) resolve(image);
        else fail();
      };
      image.onerror = fail;
      image.src = url;
    });
    imageCache.set(url, promise);
  }
  return promise;
};

const loadImage = preloadImage;

// Photos are clipped to sharp square corners. The uploadable overlay frames
// have square windows, and the print/share output must line up with them
// exactly - rounded corners showed the sheet background through the gaps.
const rounded = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => {
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
};

const drawCrop = (
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
) => {
  const crop = coverCrop(image.naturalWidth, image.naturalHeight, w / h);

  ctx.save();
  rounded(ctx, x, y, w, h);
  ctx.drawImage(image, crop.x, crop.y, crop.width, crop.height, x, y, w, h);
  ctx.restore();
};

/* -------------------------------------------------------------------------- *
 * Background patterns
 * -------------------------------------------------------------------------- *
 * The frame the guest picks is all this module paints behind the photos. The
 * shapes are declared in editor/backgrounds.ts together with the colour
 * palettes, so the picker and this painter can never drift apart.
 */

const fill = (ctx: CanvasRenderingContext2D, colour: string, w: number, h: number) => {
  ctx.fillStyle = colour;
  ctx.fillRect(0, 0, w, h);
};

/** A `#rrggbb` colour, and nothing else, may be assigned to `ctx.fillStyle`. */
const HEX_COLOUR = /^#[0-9a-f]{6}$/i;

/** Painted whenever a stored background is not a colour this build understands. */
const FALLBACK_BACKGROUND = '#f5f0e8';

/** Dot radii as a fraction of the unit, so the mix of sizes scales with the sheet. */
const POLKA_DOT_SPECS = [
  // Big bubble dots (corners & center)
  { fx: 0, fy: 0, fr: 5.6 / 60 },
  { fx: 0.5, fy: 0.5, fr: 5.6 / 60 },
  // Medium playful bubbles
  { fx: 0.25, fy: 0.75, fr: 3.6 / 60 },
  { fx: 0.75, fy: 0.25, fr: 3.6 / 60 },
  // Small sweet dots
  { fx: 14 / 60, fy: 18 / 60, fr: 2.2 / 60 },
  { fx: 46 / 60, fy: 42 / 60, fr: 2.2 / 60 },
  // Micro fairy twinkle dots
  { fx: 44 / 60, fy: 28 / 60, fr: 1.4 / 60 },
  { fx: 16 / 60, fy: 32 / 60, fr: 1.4 / 60 },
  { fx: 29 / 60, fy: 12 / 60, fr: 1.4 / 60 },
  { fx: 31 / 60, fy: 48 / 60, fr: 1.4 / 60 }
] as const;

/**
 * Playful bubbly polka dots: large bubbles, medium companion bubbles, and micro confetti dots.
 * Creates a delightful, organic, lively Korean photo booth print aesthetic.
 */
const paintPolka = (
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  unit: number,
  ink: string,
  paper: string
) => {
  fill(ctx, paper, w, h);
  const step = unit * 2;
  ctx.fillStyle = ink;
  const dot = (x: number, y: number, r: number) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  for (let y = 0; y < h + step; y += step) {
    for (let x = 0; x < w + step; x += step) {
      for (const d of POLKA_DOT_SPECS) {
        dot(x + d.fx * step, y + d.fy * step, step * d.fr);
      }
    }
  }
};

/**
 * A checkerboard: alternating filled squares, the way a gingham fabric reads.
 * Every odd row is offset by one cell, so the sheet never looks like plain
 * stripes. The paper is laid down first and only the dark cells are painted,
 * which keeps the ink fill count at half the cell count.
 */
const paintChecker = (
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  unit: number,
  ink: string,
  paper: string
) => {
  fill(ctx, paper, w, h);
  const step = unit * 2;
  ctx.fillStyle = ink;
  for (let row = 0, y = 0; y < h + unit; row++, y += unit) {
    for (let x = row % 2 ? unit : 0; x < w + unit; x += step) {
      ctx.fillRect(x, y, unit, unit);
    }
  }
};

const drawStar = (
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  rotation = 0
) => {
  const points = 5;
  const innerRadius = radius * 0.42;
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? radius : innerRadius;
    const angle = rotation + (i * Math.PI) / points - Math.PI / 2;
    const x = cx + r * Math.cos(angle);
    const y = cy + r * Math.sin(angle);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
};

const STAR_MAP = [
  { x: 0.16, y: 0.18, r: 0.38, rot: -0.12 },
  { x: 0.74, y: 0.15, r: 0.28, rot: 0.22 },
  { x: 0.44, y: 0.46, r: 0.50, rot: 0.06 },
  { x: 0.86, y: 0.52, r: 0.32, rot: -0.28 },
  { x: 0.14, y: 0.74, r: 0.26, rot: 0.18 },
  { x: 0.58, y: 0.82, r: 0.42, rot: -0.10 },
  { x: 0.92, y: 0.90, r: 0.22, rot: 0.14 },
  { x: 0.34, y: 0.94, r: 0.18, rot: -0.22 },
  { x: 0.30, y: 0.05, r: 0.16, rot: 0.10 },
  { x: 0.95, y: 0.22, r: 0.14, rot: 0.00 }
];

const paintStars = (
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  unit: number,
  ink: string,
  paper: string
) => {
  fill(ctx, paper, w, h);
  ctx.fillStyle = ink;
  const tileSize = unit * 3.6;
  for (let y = -tileSize * 0.2; y < h + tileSize; y += tileSize) {
    for (let x = -tileSize * 0.2; x < w + tileSize; x += tileSize) {
      for (const s of STAR_MAP) {
        drawStar(ctx, x + s.x * tileSize, y + s.y * tileSize, unit * s.r, s.rot);
      }
    }
  }
};

const drawHeart = (ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) => {
  ctx.beginPath();
  const topY = cy - r * 0.35;
  ctx.moveTo(cx, topY);
  ctx.bezierCurveTo(cx - r * 0.75, topY - r * 0.7, cx - r * 1.25, topY + r * 0.55, cx, cy + r * 0.95);
  ctx.bezierCurveTo(cx + r * 1.25, topY + r * 0.55, cx + r * 0.75, topY - r * 0.7, cx, topY);
  ctx.closePath();
  ctx.fill();
};

const paintHearts = (
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  unit: number,
  ink: string,
  paper: string
) => {
  fill(ctx, paper, w, h);
  const step = unit * 2;
  ctx.fillStyle = ink;
  const heartRadius = unit * 0.36;
  for (let row = 0, y = 0; y < h + step; row++, y += unit) {
    for (let x = row % 2 ? unit : 0; x < w + step; x += step) {
      drawHeart(ctx, x, y, heartRadius);
    }
  }
};

const paintGingham = (
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  unit: number,
  ink: string,
  paper: string
) => {
  fill(ctx, paper, w, h);
  const step = unit * 2;
  ctx.save();
  ctx.fillStyle = ink;
  ctx.globalAlpha = 0.42;
  // Horizontal bands
  for (let y = 0; y < h + unit; y += step) {
    ctx.fillRect(0, y, w, unit);
  }
  // Vertical bands
  for (let x = 0; x < w + unit; x += step) {
    ctx.fillRect(x, 0, unit, h);
  }
  ctx.restore();
};

const paintStripesV = (
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  unit: number,
  ink: string,
  paper: string
) => {
  fill(ctx, paper, w, h);
  const step = unit * 2;
  ctx.fillStyle = ink;
  for (let x = 0; x < w + unit; x += step) {
    ctx.fillRect(x, 0, unit, h);
  }
};

const paintStripesH = (
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  unit: number,
  ink: string,
  paper: string
) => {
  fill(ctx, paper, w, h);
  const step = unit * 2;
  ctx.fillStyle = ink;
  for (let y = 0; y < h + unit; y += step) {
    ctx.fillRect(0, y, w, unit);
  }
};

const RAINBOW_COLORS = ['#ef4444', '#f97316', '#eab308', '#10b981', '#06b6d4', '#1d4ed8', '#7c3aed', '#ec4899'];

const paintRainbowV = (
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  unit: number
) => {
  const stripeW = Math.max(6, unit * 0.8);
  for (let x = 0, c = 0; x < w + stripeW; x += stripeW, c++) {
    ctx.fillStyle = RAINBOW_COLORS[c % RAINBOW_COLORS.length]!;
    ctx.fillRect(x, 0, stripeW, h);
  }
};

const PASTEL_COLORS = ['#3b82f6', '#2dd4bf', '#fbbf24', '#fb923c', '#c084fc'];

const paintPastelH = (
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  unit: number
) => {
  const stripeH = Math.max(6, unit * 0.85);
  for (let y = 0, c = 0; y < h + stripeH; y += stripeH, c++) {
    ctx.fillStyle = PASTEL_COLORS[c % PASTEL_COLORS.length]!;
    ctx.fillRect(0, y, w, stripeH);
  }
};

/**
 * Paints the sheet behind the photos.
 *
 * A background is either a flat hex colour or a recolourable pattern string of
 * the form `pattern:<shape>:<ink>:<paper>:<size>` (see editor/backgrounds.ts).
 * Anything unrecognised falls back to a known solid colour rather than leaving
 * the sheet half-painted, because a guest can restore an older session whose
 * stored value this build no longer understands.
 */
export function drawBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  scale: number,
  background: string
) {
  const spec = decodePattern(background);
  if (spec) {
    const unit = Math.max(8, spec.size * scale);
    switch (spec.shape) {
      case 'grid':
        paintChecker(ctx, width, height, unit, spec.ink, spec.paper);
        break;
      case 'polka':
        paintPolka(ctx, width, height, unit, spec.ink, spec.paper);
        break;
      case 'stars':
        paintStars(ctx, width, height, unit, spec.ink, spec.paper);
        break;
      case 'hearts':
        paintHearts(ctx, width, height, unit, spec.ink, spec.paper);
        break;
      case 'gingham':
        paintGingham(ctx, width, height, unit, spec.ink, spec.paper);
        break;
      case 'stripes-v':
        paintStripesV(ctx, width, height, unit, spec.ink, spec.paper);
        break;
      case 'stripes-h':
        paintStripesH(ctx, width, height, unit, spec.ink, spec.paper);
        break;
      case 'rainbow-v':
        paintRainbowV(ctx, width, height, unit);
        break;
      case 'pastel-h':
        paintPastelH(ctx, width, height, unit);
        break;
      default:
        paintPolka(ctx, width, height, unit, spec.ink, spec.paper);
        break;
    }
    return;
  }
  // Only a real hex colour is handed to the canvas. A `pattern:` value that
  // failed to decode - a legacy id, a truncated string, a hand-edited session -
  // is not a CSS colour, and the browser *silently ignores* an invalid
  // assignment to fillStyle, which would leave the sheet painted in whatever
  // colour happened to be set before. Falling back to a known hex keeps the
  // output deterministic instead of depending on leftover canvas state.
  fill(ctx, HEX_COLOUR.test(background) ? background : FALLBACK_BACKGROUND, width, height);
}

/**
 * Paints the guest's stickers on top of the finished sheet. Stickers are
 * placed by fraction, so the preview and the full-resolution print line up.
 * A sticker that will not load is skipped silently - the sheet is still a
 * perfectly good photo without it, and a single bad sticker must never fail
 * the whole export.
 */
export interface LoadedSticker {
  sticker: PlacedSticker;
  image: HTMLImageElement;
}

/**
 * Resolves the artwork for every sticker once, so callers that paint many
 * frames (the timelapse exporter) can draw synchronously inside their loop.
 * Stickers that fail to load are skipped silently.
 */
export const loadStickerImages = async (
  stickers: readonly PlacedSticker[]
): Promise<LoadedSticker[]> => {
  const loaded: LoadedSticker[] = [];
  for (const placed of stickers) {
    const def = stickerById(placed.stickerId);
    if (!def) continue;
    try {
      loaded.push({ sticker: placed, image: await loadImage(stickerSvgUrl(def)) });
    } catch {
      // skip broken stickers
    }
  }
  return loaded;
};

/** Paints preloaded stickers synchronously (used by the video frame loop). */
export const paintStickers = (
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  loaded: readonly LoadedSticker[]
): void => {
  for (const { sticker: placed, image } of loaded) {
    const sizePx = placed.size * canvasWidth;
    ctx.save();
    ctx.translate(placed.x * canvasWidth, placed.y * canvasHeight);
    ctx.rotate((placed.rotation * Math.PI) / 180);
    if (placed.flip) ctx.scale(-1, 1);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, -sizePx / 2, -sizePx / 2, sizePx, sizePx);
    ctx.restore();
  }
};

export const drawStickers = async (
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  stickers: readonly PlacedSticker[]
): Promise<void> => {
  const loaded = await loadStickerImages(stickers);
  paintStickers(ctx, canvasWidth, canvasHeight, loaded);
};

/**
 * Renders the finished photo: a background, then the captured photos in their
 * layout cells, then the admin overlay frame, then the guest's stickers.
 */
export async function renderComposition(
  canvas: HTMLCanvasElement,
  layout: LayoutDefinition,
  photos: CapturedPhoto[],
  background: string,
  scale = 1,
  frameOverlay?: string | null,
  overlayCells?: Array<{ x: number; y: number; width: number; height: number }> | null,
  stickers: readonly PlacedSticker[] = []
) {
  canvas.width = Math.round(layout.width * scale);
  canvas.height = Math.round(layout.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas rendering is not available.');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // 1. The background, which is the guest's colour or one of the patterns.
  drawBackground(ctx, canvas.width, canvas.height, scale, background);

  // 2. The captured photos, one per layout cell.
  const originalImages = await Promise.all(
    photos.slice(0, layout.photoCount).map(photo => loadImage(photo.localUrl))
  );
  if (originalImages.some(image => !image.complete || image.naturalWidth === 0)) {
    throw new Error('A captured photo is not ready to render yet.');
  }
  for (let i = 0; i < originalImages.length; i++) {
    const cell = layout.cells[i];
    const image = originalImages[i]!;
    ctx.save();
    if (overlayCells && overlayCells[i]) {
      // An overlay frame brings its own window geometry: the photos are drawn
      // straight into it in canvas pixels, ignoring the base layout cells.
      const overlayCell = overlayCells[i]!;
      drawCrop(ctx, image, overlayCell.x * canvas.width, overlayCell.y * canvas.height, overlayCell.width * canvas.width, overlayCell.height * canvas.height);
    } else {
      if (!cell) {
        ctx.restore();
        continue;
      }
      ctx.scale(scale, scale);
      const x = cell.x * layout.width;
      const y = cell.y * layout.height;
      const w = cell.width * layout.width;
      const h = cell.height * layout.height;
      drawCrop(ctx, image, x, y, w, h);
      if (layout.border) {
        ctx.strokeStyle = 'rgba(255,255,255,.9)';
        ctx.lineWidth = layout.border;
        ctx.strokeRect(x, y, w, h);
      }
    }
    ctx.restore();
  }

  // 3. The admin overlay frame (transparent PNG), painted over everything.
  // A broken or missing overlay must never fail the whole render — the
  // guest simply gets the photo without the decorative frame.
  if (frameOverlay) {
    try {
      const overlay = await loadImage(frameOverlay);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(overlay, 0, 0, canvas.width, canvas.height);
    } catch {
      // skip the overlay silently
    }
  }

  // 4. The guest's stickers, painted last so they sit on top of the photos
  // and the frame - they are the decoration the guest just chose.
  if (stickers.length) {
    await drawStickers(ctx, canvas.width, canvas.height, stickers);
  }

  return canvas;
}

export const canvasBlob = (canvas: HTMLCanvasElement, type = 'image/jpeg', quality = 0.98) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('The final image could not be encoded.'))), type, quality)
  );

export const makePreview = async (canvas: HTMLCanvasElement) => {
  const preview = document.createElement('canvas');
  const scale = Math.min(1, 480 / Math.max(canvas.width, canvas.height));
  preview.width = Math.max(1, Math.round(canvas.width * scale));
  preview.height = Math.max(1, Math.round(canvas.height * scale));
  const context = preview.getContext('2d');
  if (context) {
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(canvas, 0, 0, preview.width, preview.height);
  }
  return canvasBlob(preview, 'image/jpeg', 0.8);
};
