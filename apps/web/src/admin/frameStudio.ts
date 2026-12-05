/**
 * Client-side frame studio primitives.
 *
 * Everything here runs in the booth's browser: the uploaded artwork never
 * leaves the machine unprocessed, and the admin sees the exact chroma-keyed
 * result before saving. Kept framework-free so it can be unit-tested and
 * reused by the settings page.
 */

export interface CellRect { x: number; y: number; width: number; height: number }

const idx = (x: number, y: number, w: number) => (y * w + x) * 4;

/**
 * Finds the dominant green in an image — chroma artwork drawn by generators
 * is overwhelmingly pure green, so the most common green bucket wins. Returns
 * null when the artwork has no meaningful green at all (already transparent,
 * or a non-chroma frame), in which case keying is simply skipped.
 */
export const sampleDominantGreen = (imageData: ImageData): [number, number, number] | null => {
  const d = imageData.data;
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i]!, g = d[i + 1]!, b = d[i + 2]!;
    if (g > r + 40 && g > b + 40 && g > 50) {
      const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
      const bucket = buckets.get(key);
      if (bucket) {
        bucket.n += 1; bucket.r += r; bucket.g += g; bucket.b += b;
      } else {
        buckets.set(key, { n: 1, r, g, b });
      }
    }
  }
  let best: { n: number; r: number; g: number; b: number } | null = null;
  for (const bucket of buckets.values()) {
    if (!best || bucket.n > best.n) best = bucket;
  }
  if (!best || best.n < 500) return null;
  return [Math.round(best.r / best.n), Math.round(best.g / best.n), Math.round(best.b / best.n)];
};

/**
 * Keys `key` out of the image, feathering the edge instead of stamping a hard
 * edge (JPEG artwork leaves a halo). Alphas are composited as min(current,
 * computed) so artwork that is already transparent stays transparent.
 */
export const chromaKey = (
  imageData: ImageData,
  key: readonly [number, number, number],
  tolerance: number
): ImageData => {
  const out = new ImageData(new Uint8ClampedArray(imageData.data), imageData.width, imageData.height);
  const d = out.data;
  const softStart = tolerance * 0.55;
  const feather = Math.max(1, tolerance - softStart);
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i]!, g = d[i + 1]!, b = d[i + 2]!;
    const dr = r - key[0], dg = g - key[1], db = b - key[2];
    const dist = Math.sqrt(dr * dr + dg * dg + db * db);
    if (dist < tolerance) {
      const alpha = dist < softStart ? 0 : Math.round((255 * (dist - softStart)) / feather);
      d[i + 3] = Math.min(d[i + 3]!, alpha);
      // Despill: the surviving edge pixels keep a green cast towards the
      // neighbours' colours instead of glowing neon.
      const limit = Math.max(r, b) + 18;
      if (g > limit) d[i + 1] = limit;
    } else if (g >= r - 25 && g >= b - 25) {
      const limit = Math.max(r, b) + 25;
      if (g > limit) d[i + 1] = limit;
    }
  }
  return out;
};

/** Labels connected components at `alpha > 0`, dropping tiny opaque islands (noise). */
export const despeckle = (imageData: ImageData, maxIslandPx = 220): ImageData => {
  const { width: w, height: h } = imageData;
  const d = imageData.data;
  const label = new Int32Array(w * h).fill(-1);
  const stack = new Int32Array(w * h);
  const sizes: number[] = [];
  let next = 0;
  for (let seed = 0; seed < w * h; seed += 1) {
    if (label[seed] !== -1 || d[seed * 4 + 3]! < 128) continue;
    let sp = 0;
    stack[sp] = seed; sp += 1; label[seed] = next;
    let size = 0;
    while (sp > 0) {
      sp -= 1;
      const p = stack[sp]!;
      size += 1;
      const x = p % w;
      const y = (p / w) | 0;
      const neighbours = [
        x > 0 ? p - 1 : -1,
        x < w - 1 ? p + 1 : -1,
        y > 0 ? p - w : -1,
        y < h - 1 ? p + w : -1
      ];
      for (const q of neighbours) {
        if (q >= 0 && label[q] === -1 && d[q * 4 + 3]! >= 128) {
          label[q] = next;
          stack[sp] = q; sp += 1;
        }
      }
    }
    sizes.push(size);
    next += 1;
  }
  const drop = new Set<number>();
  for (let i = 0; i < sizes.length; i += 1) if (sizes[i]! < maxIslandPx) drop.add(i);
  if (drop.size === 0) return imageData;
  const out = new ImageData(new Uint8ClampedArray(imageData.data), w, h);
  for (let p = 0; p < w * h; p += 1) {
    if (drop.has(label[p]!)) out.data[p * 4 + 3] = 0;
  }
  return out;
};

/**
 * Locates the transparent window holes and returns their boxes normalized to
 * the frame's dimensions, largest first, sorted top-to-bottom for display.
 * Falls back to the four evenly spaced slots of the booth layout when the
 * artwork has no detectable windows.
 */
export const findWindows = (imageData: ImageData, count = 4): CellRect[] => {
  const { width: w, height: h } = imageData;
  const d = imageData.data;
  const label = new Int32Array(w * h).fill(-1);
  const stack = new Int32Array(w * h);
  const components: Array<{ size: number; minX: number; minY: number; maxX: number; maxY: number }> = [];
  let next = 0;
  for (let seed = 0; seed < w * h; seed += 1) {
    if (label[seed] !== -1 || d[seed * 4 + 3]! >= 128) continue;
    let sp = 0;
    stack[sp] = seed; sp += 1; label[seed] = next;
    let size = 0;
    let minX = w, minY = h, maxX = -1, maxY = -1;
    while (sp > 0) {
      sp -= 1;
      const p = stack[sp]!;
      size += 1;
      const x = p % w;
      const y = (p / w) | 0;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      const neighbours = [
        x > 0 ? p - 1 : -1,
        x < w - 1 ? p + 1 : -1,
        y > 0 ? p - w : -1,
        y < h - 1 ? p + w : -1
      ];
      for (const q of neighbours) {
        if (q >= 0 && label[q] === -1 && d[q * 4 + 3]! < 128) {
          label[q] = next;
          stack[sp] = q; sp += 1;
        }
      }
    }
    components.push({ size, minX, minY, maxX, maxY });
    next += 1;
  }
  const largest = [...components]
    .sort((a, b) => b.size - a.size)
    .filter(component => component.size > (w * h) / 2000)
    .slice(0, count)
    .sort((a, b) => a.minY - b.minY);
  if (largest.length < count) {
    return evenCells();
  }
  return largest.map(component => ({
    x: component.minX / w,
    y: component.minY / h,
    width: (component.maxX - component.minX + 1) / w,
    height: (component.maxY - component.minY + 1) / h
  }));
};

/** The booth's base strip geometry: 4 cells with the same rhythm as layout-4strip. */
export const evenCells = (): CellRect[] => [
  { x: 0.05, y: 0.02, width: 0.9, height: 0.2278 },
  { x: 0.05, y: 0.265, width: 0.9, height: 0.2278 },
  { x: 0.05, y: 0.51, width: 0.9, height: 0.2278 },
  { x: 0.05, y: 0.755, width: 0.9, height: 0.2278 }
];

export const clampCell = (cell: CellRect): CellRect => {
  const width = Math.min(Math.max(cell.width, 0.02), 1);
  const height = Math.min(Math.max(cell.height, 0.02), 1);
  const x = Math.min(Math.max(cell.x, 0), 1 - width);
  const y = Math.min(Math.max(cell.y, 0), 1 - height);
  return { x, y, width, height };
};

const cover = (srcW: number, srcH: number, dstW: number, dstH: number) => {
  const scale = Math.max(dstW / srcW, dstH / srcH);
  const width = Math.round(srcW * scale);
  const height = Math.round(srcH * scale);
  return { width, height, dx: (dstW - width) / 2, dy: (dstH - height) / 2 };
};

/** Paints one numbered slot of the synthetic "test photo" (rainbow stripes + digit). */
export const drawTestPhoto = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, index: number): void => {
  const hues: Array<[number, number]> = [[335, 0.55], [205, 0.5], [265, 0.45], [25, 0.55]];
  const [hue] = hues[index % hues.length]!;
  const gradient = ctx.createLinearGradient(x, y, x + w, y + h);
  gradient.addColorStop(0, `hsl(${hue} 85% 55%)`);
  gradient.addColorStop(0.5, `hsl(${(hue + 60) % 360} 80% 60%)`);
  gradient.addColorStop(1, `hsl(${(hue + 120) % 360} 75% 45%)`);
  ctx.fillStyle = gradient;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  for (let py = y + 8; py < y + h; py += 16) ctx.fillRect(x, py, w, 3);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.arc(x + w / 2, y + h / 2, Math.min(w, h) * 0.27, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = `hsl(${hue} 80% 35%)`;
  ctx.font = `900 ${Math.round(Math.min(w, h) * 0.3)}px "Athiti", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(index + 1), x + w / 2, y + h / 2 + 1);
};

/**
 * The studio's live composite: checkerboard under the translucent windows,
 * the synthetic test photo inside them, then the artwork on top — the exact
 * same stack the final render uses.
 */
export const drawStudioPreview = (
  canvas: HTMLCanvasElement,
  cells: CellRect[],
  overlay: CanvasImageSource | null
): void => {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#2b2c33';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#3a3b44';
  const tile = Math.max(12, Math.round(w / 12));
  for (let yy = 0; yy < h; yy += tile) {
    for (let xx = 0; xx < w; xx += tile) {
      if (((xx / tile) + (yy / tile)) % 2 === 0) ctx.fillRect(xx, yy, tile, tile);
    }
  }
  for (let i = 0; i < Math.min(cells.length, 4); i += 1) {
    const cell = cells[i]!;
    const cx = cell.x * w, cy = cell.y * h, cw = cell.width * w, ch = cell.height * h;
    ctx.save();
    ctx.beginPath();
    ctx.rect(cx, cy, cw, ch);
    ctx.clip();
    drawTestPhoto(ctx, cx, cy, cw, ch, i);
    // Crosshair so the admin can see exactly where the slot ends.
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = Math.max(1, w / 240);
    ctx.beginPath();
    ctx.moveTo(cx + cw / 2, cy); ctx.lineTo(cx + cw / 2, cy + ch);
    ctx.moveTo(cx, cy + ch / 2); ctx.lineTo(cx + cw, cy + ch / 2);
    ctx.stroke();
    ctx.restore();
  }
  if (overlay) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(overlay, 0, 0, w, h);
  }
};

/** Expensive-but-honest: runs the whole artwork through the keyer and returns the PNG data URL. */
export const processArtwork = (
  source: ImageData,
  key: [number, number, number] | null,
  tolerance: number
): { imageData: ImageData; windows: CellRect[] } => {
  let keyed = source;
  if (key) keyed = chromaKey(source, key, tolerance);
  keyed = despeckle(keyed);
  return { imageData: keyed, windows: findWindows(keyed) };
};
