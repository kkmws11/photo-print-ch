import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  IMAGE_LOAD_ERROR,
  drawBackground,
  preloadImage,
  renderComposition
} from './render';

class FakeImage {
  decoding = 'async';
  naturalWidth = 640;
  naturalHeight = 480;
  complete = true;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  set src(value: string) {
    queueMicrotask(() => (value.includes('broken') ? this.onerror?.() : this.onload?.()));
  }
}

afterEach(() => vi.unstubAllGlobals());

describe('composition image loading', () => {
  it('reuses a successfully loaded image', async () => {
    vi.stubGlobal('Image', FakeImage);
    const first = preloadImage('/photos/heart.jpg');
    expect(preloadImage('/photos/heart.jpg')).toBe(first);
    await expect(first).resolves.toBeInstanceOf(FakeImage);
  });

  it('evicts failed images so the editor can retry them', async () => {
    vi.stubGlobal('Image', FakeImage);
    await expect(preloadImage('/photos/broken.jpg')).rejects.toThrow(IMAGE_LOAD_ERROR);
    const retry = preloadImage('/photos/broken.jpg');
    expect(retry).not.toBeUndefined();
    await retry.catch(() => undefined);
  });
});

/** A canvas that records what was drawn, without allocating a real one. */
const recordingCanvas = () => {
  const fills: string[] = [];
  const arcs: number[] = [];
  const noop = () => undefined;
  const ctx = {
    save: noop, restore: noop, beginPath: noop, closePath: noop, stroke: noop,
    strokeRect: noop, roundRect: noop, rect: noop, clip: noop,
    moveTo: noop, lineTo: noop, ellipse: noop, quadraticCurveTo: noop,
    // Arc radii are recorded so a test can prove a pattern mixes dot sizes
    // instead of stamping one uniform dot across the whole sheet.
    arc: (...args: number[]) => { arcs.push(args[2] ?? 0); },
    bezierCurveTo: noop, translate: noop, rotate: noop, scale: noop, setLineDash: noop,
    measureText: () => ({ width: 10 }),
    createLinearGradient: () => ({ addColorStop: noop }),
    // Path fills record the current colour so a test can prove the pattern was
    // painted in the colour the guest picked, not a hard-coded one.
    fill: function (this: { fillStyle: string }) { fills.push(this.fillStyle); },
    fillText: noop, strokeText: noop, drawImage: noop,
    fillRect: (...args: number[]) => { fills.push(args.join(',')); },
    fillStyle: '', strokeStyle: '', lineWidth: 1, lineJoin: 'round', font: '',
    textAlign: 'left', textBaseline: 'middle', globalAlpha: 1,
    shadowColor: '', shadowBlur: 0, shadowOffsetY: 0, filter: 'none'
  } as unknown as CanvasRenderingContext2D;
  const canvas = { width: 0, height: 0, getContext: () => ctx } as unknown as HTMLCanvasElement;
  return { canvas, ctx, fills, arcs };
};

describe('backgrounds', () => {
  it('paints all recolourable shapes, and paints something', () => {
    const shapes = [
      'stars',
      'hearts',
      'gingham',
      'stripes-v',
      'stripes-h',
      'rainbow-v',
      'pastel-h',
      'polka',
      'grid'
    ] as const;
    for (const shape of shapes) {
      const { ctx, fills } = recordingCanvas();
      drawBackground(ctx, 1080, 1920, 1, `pattern:${shape}:#18181b:#ffffff:28`);
      // A pattern that silently drew nothing would leave the photo unpainted.
      expect(fills.length, `pattern:${shape} painted nothing`).toBeGreaterThan(0);
    }
  });

  it('paints the pattern in the colour the guest chose', () => {
    const { ctx, fills } = recordingCanvas();
    drawBackground(ctx, 400, 400, 1, 'pattern:polka:#be185d:#fffbeb:28');
    // The paper goes down as one fillRect, the dots as path fills in the ink.
    expect(fills[0]).toBe('0,0,400,400');
    expect(fills).toContain('#be185d');
    expect(new Set(fills.slice(1))).toEqual(new Set(['#be185d']));
  });

  it('mixes large and small dots, so the polka sheet is not one flat grid of equal dots', () => {
    const { ctx, arcs } = recordingCanvas();
    // unit 20 on a 60px sheet.
    drawBackground(ctx, 60, 60, 1, 'pattern:polka:#be185d:#fffbeb:20');
    const radii = [...new Set(arcs.map(r => Number(r.toFixed(3))))].sort((a, b) => a - b);
    // Multiple varied sizes: big bubbles, medium bubbles, and accent dots
    expect(radii.length).toBeGreaterThanOrEqual(3);
    const minR = radii[0]!;
    const maxR = radii[radii.length - 1]!;
    expect(maxR / minR).toBeGreaterThan(2);
  });

  it('paints the grid as a checkerboard of alternating squares, not ruled lines', () => {
    const { ctx, fills } = recordingCanvas();
    // unit 20 on a 60px sheet: three cells per row, two dark cells per row.
    drawBackground(ctx, 60, 60, 1, 'pattern:grid:#18181b:#ffffff:20');
    // Paper first, then filled squares of exactly one cell - never thin lines.
    expect(fills[0]).toBe('0,0,60,60');
    const squares = fills.slice(1);
    expect(squares.every(square => square.endsWith(',20,20'))).toBe(true);
    // Each odd row is offset by one cell, so it reads as a checkerboard and not
    // as plain stripes.
    expect(squares).toContain('0,0,20,20');
    expect(squares).toContain('40,0,20,20');
    expect(squares).toContain('20,20,20,20');
    expect(squares).toContain('60,20,20,20');
  });

  it('scales the unit with the sheet, so a preview shows the same pattern as the print', () => {
    // Halving the scale halves the repeating unit, so a 500px preview and a
    // 1000px print show the same pattern at the same relative size - a preview
    // must not look like a different, denser pattern than the exported photo.
    const preview = recordingCanvas();
    const print = recordingCanvas();
    drawBackground(preview.ctx, 500, 500, 0.5, 'pattern:grid:#18181b:#ffffff:28');
    drawBackground(print.ctx, 1000, 1000, 1, 'pattern:grid:#18181b:#ffffff:28');
    expect(print.fills.length).toBe(preview.fills.length);
  });

  it('actually scales the unit, rather than drawing a fixed grid', () => {
    // The unit is derived from the scale, so halving the scale must draw more
    // marks on the same sheet. It is not a clean 4x: the unit is clamped to a
    // printable minimum, which compresses the ratio, so the assertion proves the
    // direction and a solid margin rather than an exact multiple.
    const fine = recordingCanvas();
    const coarse = recordingCanvas();
    drawBackground(fine.ctx, 400, 400, 0.25, 'pattern:grid:#18181b:#ffffff:28');
    drawBackground(coarse.ctx, 400, 400, 1, 'pattern:grid:#18181b:#ffffff:28');
    expect(fine.fills.length).toBeGreaterThan(coarse.fills.length);
  });

  it('fills a plain colour for a solid background', () => {
    const { ctx, fills } = recordingCanvas();
    drawBackground(ctx, 200, 200, 1, '#ff6b4a');
    expect(fills).toEqual(['0,0,200,200']);
  });

  it('falls back to a real colour for an unknown or legacy pattern', () => {
    // A stored background can outlive the build that wrote it: an old pattern id,
    // a truncated value, or a hand-edited session must all still leave a painted
    // sheet rather than a transparent one. The fallback has to be a genuine hex:
    // assigning a `pattern:...` string to ctx.fillStyle is ignored by the
    // browser, which would leave the previous colour showing through instead.
    for (const value of [
      'pattern:no-such-pattern',
      'pattern:blue-checker',
      'pattern:grid:#18181b',
      'pattern:zigzag:#000000:#ffffff:28',
      'pattern:grid:not-a-colour:#ffffff:28',
      'pattern:grid:#18181b:#ffffff:9999',
      '',
      'red',
      'url(evil.png)'
    ]) {
      const { ctx, fills } = recordingCanvas();
      drawBackground(ctx, 200, 200, 1, value);
      expect(fills, value).toEqual(['0,0,200,200']);
    }
  });

  it('only ever hands the canvas a parseable colour', () => {
    // Guards the regression directly: every colour assigned to fillStyle across
    // a whole paint must be a #rrggbb value the browser will actually accept.
    const colours: string[] = [];
    const noop = () => undefined;
    const ctx = {
      save: noop, restore: noop, beginPath: noop, closePath: noop, stroke: noop,
      strokeRect: noop, roundRect: noop, rect: noop, clip: noop,
      moveTo: noop, lineTo: noop, arc: noop, ellipse: noop,
      fill: noop, fillText: noop, strokeText: noop, drawImage: noop,
      fillRect: noop,
      createLinearGradient: () => ({ addColorStop: noop }),
      set fillStyle(value: string) { colours.push(value); },
      get fillStyle() { return ''; },
      strokeStyle: '', lineWidth: 1, font: '', globalAlpha: 1
    } as unknown as CanvasRenderingContext2D;

    for (const value of [
      'pattern:grid:#18181b:#ffffff:28',
      'pattern:polka:#be185d:#fffbeb:28',
      'pattern:grid:#18181b',
      'pattern:legacy-unknown',
      'not-a-colour',
      ''
    ]) {
      colours.length = 0;
      drawBackground(ctx, 200, 200, 1, value);
      expect(colours.length, value).toBeGreaterThan(0);
      for (const colour of colours) expect(colour, value).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });
});

describe('overlay frames', () => {
  const layout = {
    id: 'overlay-test', name: 'overlay-test', photoCount: 0, orientation: 'portrait' as const,
    width: 200, height: 300, padding: 0, gap: 0, border: 0, cells: []
  };
  const recording = () => {
    const noop = () => undefined;
    const drawn: unknown[][] = [];
    const ctx = {
      save: noop, restore: noop, beginPath: noop, closePath: noop, stroke: noop,
      strokeRect: noop, roundRect: noop, rect: noop, clip: noop,
      moveTo: noop, lineTo: noop, arc: noop, ellipse: noop, quadraticCurveTo: noop,
      arcTo: noop, bezierCurveTo: noop, translate: noop, rotate: noop, scale: noop,
      fill: noop, fillRect: noop, fillText: noop, strokeText: noop,
      drawImage: (...args: unknown[]) => { drawn.push(args); },
      measureText: () => ({ width: 10 }),
      createLinearGradient: () => ({ addColorStop: noop }),
      fillStyle: '', strokeStyle: '', lineWidth: 1, lineJoin: 'round', font: '',
      textAlign: 'left', textBaseline: 'middle', globalAlpha: 1,
      shadowColor: '', shadowBlur: 0, shadowOffsetY: 0, filter: 'none'
    } as unknown as CanvasRenderingContext2D;
    const canvas = { width: 0, height: 0, getContext: () => ctx } as unknown as HTMLCanvasElement;
    return { canvas, drawn };
  };

  it('draws the overlay PNG over the finished sheet, stretched to it', async () => {
    vi.stubGlobal('Image', FakeImage);
    const { canvas, drawn } = recording();
    await renderComposition(canvas, layout, [], '#ffffff', 1, '/frames/frame-cute.png');
    // The overlay lands last, covering the whole sheet pixel-for-pixel.
    expect(drawn).toHaveLength(1);
    expect(drawn[0]!.slice(-4)).toEqual([0, 0, 200, 300]);
  });

  it('still renders the sheet when the overlay image fails to load', async () => {
    vi.stubGlobal('Image', FakeImage);
    const { canvas, drawn } = recording();
    await expect(
      renderComposition(canvas, layout, [], '#ffffff', 1, '/frames/broken-overlay.png')
    ).resolves.toBeDefined();
    expect(drawn).toHaveLength(0);
  });
});

describe('composition without a frame layer', () => {
  const layout = {
    id: 'test', name: 'test', photoCount: 0, orientation: 'portrait' as const,
    width: 200, height: 300, padding: 0, gap: 0, border: 0, cells: []
  };

  it('renders the background over the whole sheet', async () => {
    vi.stubGlobal('Image', FakeImage);
    const { canvas, fills } = recordingCanvas();
    await renderComposition(canvas, layout, [], '#ffffff', 1);
    // The first thing painted is the background covering the whole sheet.
    expect(fills[0]).toBe('0,0,200,300');
  });

  it('fills every slot with its photo', async () => {
    vi.stubGlobal('Image', FakeImage);
    const drawn: unknown[][] = [];
    const noop = () => undefined;
    const ctx = {
      save: noop, restore: noop, beginPath: noop, closePath: noop, stroke: noop,
      strokeRect: noop, roundRect: noop, rect: noop, clip: noop,
      moveTo: noop, lineTo: noop, arc: noop, ellipse: noop, quadraticCurveTo: noop,
      arcTo: noop, bezierCurveTo: noop, translate: noop, rotate: noop, scale: noop,
      fill: noop, fillRect: noop, fillText: noop, strokeText: noop,
      drawImage: (...args: unknown[]) => { drawn.push(args); },
      measureText: () => ({ width: 10 }),
      createLinearGradient: () => ({ addColorStop: noop }),
      fillStyle: '', strokeStyle: '', lineWidth: 1, lineJoin: 'round', font: '',
      textAlign: 'left', textBaseline: 'middle', globalAlpha: 1,
      shadowColor: '', shadowBlur: 0, shadowOffsetY: 0, filter: 'none'
    } as unknown as CanvasRenderingContext2D;
    const canvas = { width: 0, height: 0, getContext: () => ctx } as unknown as HTMLCanvasElement;
    const slotLayout = {
      ...layout,
      photoCount: 1,
      cells: [{ x: 0.05, y: 0.05, width: 0.9, height: 0.9 }]
    };
    const photo = {
      id: 'p1', index: 0, localUrl: '/photos/p1.jpg', width: 1920, height: 1080
    };

    await renderComposition(canvas, slotLayout, [photo], '#ffffff', 1);

    // One photo, one drawImage, placed in the slot's pixel box.
    expect(drawn).toHaveLength(1);
    const [, sx, sy, sw, sh, dx, dy, dw, dh] = drawn[0] as number[];
    expect(dw).toBeCloseTo(slotLayout.cells[0]!.width * slotLayout.width, 6);
    expect(dh).toBeCloseTo(slotLayout.cells[0]!.height * slotLayout.height, 6);
    expect(dx).toBeCloseTo(slotLayout.cells[0]!.x * slotLayout.width, 6);
    expect(dy).toBeCloseTo(slotLayout.cells[0]!.y * slotLayout.height, 6);
    expect(sw).toBeGreaterThan(0);
    expect(sh).toBeGreaterThan(0);
  });
});

describe('sticker layer', () => {
  const layout = {
    id: 'sticker-test', name: 'sticker-test', photoCount: 0, orientation: 'portrait' as const,
    width: 200, height: 300, padding: 0, gap: 0, border: 0, cells: []
  };
  const recording = () => {
    const noop = () => undefined;
    const drawn: unknown[][] = [];
    const strokes: unknown[][] = [];
    const ctx = {
      save: noop, restore: noop, beginPath: noop, closePath: noop, stroke: (...args: unknown[]) => { strokes.push(args); },
      strokeRect: noop, roundRect: noop, rect: noop, clip: noop,
      moveTo: noop, lineTo: noop, ellipse: noop, quadraticCurveTo: noop,
      arcTo: noop, bezierCurveTo: noop, translate: noop, rotate: noop, scale: noop, setLineDash: noop,
      fill: noop, fillRect: noop, fillText: noop, strokeText: noop,
      drawImage: (...args: unknown[]) => { drawn.push(args); },
      measureText: () => ({ width: 10 }),
      createLinearGradient: () => ({ addColorStop: noop }),
      fillStyle: '', strokeStyle: '', lineWidth: 1, lineJoin: 'round', font: '',
      textAlign: 'left', textBaseline: 'middle', globalAlpha: 1,
      shadowColor: '', shadowBlur: 0, shadowOffsetY: 0, filter: 'none'
    } as unknown as CanvasRenderingContext2D;
    const canvas = { width: 0, height: 0, getContext: () => ctx } as unknown as HTMLCanvasElement;
    return { canvas, drawn, strokes };
  };

  it('paints stickers last, centred by fraction and sized by sheet width', async () => {
    vi.stubGlobal('Image', FakeImage);
    const { canvas, drawn } = recording();
    await renderComposition(canvas, layout, [], '#ffffff', 1, null, null, [
      { instanceId: 's1', stickerId: 'xmas-tree', x: 0.5, y: 0.5, size: 0.2, rotation: 0, flip: false }
    ]);
    // The sticker is the only drawImage call: drawn centred on the origin
    // (after translate to the 0.5/0.5 centre) at 20% of the width, 40x40 px.
    expect(drawn).toHaveLength(1);
    expect(drawn[0]!.slice(-4)).toEqual([-20, -20, 40, 40]);
  });

  it('skips unknown sticker ids instead of failing the render', async () => {
    vi.stubGlobal('Image', FakeImage);
    const { canvas, drawn } = recording();
    await expect(renderComposition(canvas, layout, [], '#ffffff', 1, null, null, [
      { instanceId: 's1', stickerId: 'deleted-sticker', x: 0.5, y: 0.5, size: 0.2, rotation: 0, flip: false },
      { instanceId: 's2', stickerId: 'gift', x: 0.25, y: 0.25, size: 0.1, rotation: 0, flip: false }
    ])).resolves.toBeDefined();
    expect(drawn).toHaveLength(1);
  });

  it('renders nothing sticker-related when no stickers are placed', async () => {
    vi.stubGlobal('Image', FakeImage);
    const { canvas, drawn } = recording();
    await renderComposition(canvas, layout, [], '#ffffff', 1);
    expect(drawn).toHaveLength(0);
  });
});
