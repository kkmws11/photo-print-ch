import { describe, expect, it } from 'vitest';
import {
  CHRISTMAS_PRESET,
  MAX_STICKERS,
  STICKERS,
  defaultPlacement,
  sanitizePlacedStickers,
  stickerById,
  stickerContainsPoint,
  stickerSvgUrl,
  stickersInCategory
} from './stickers';

describe('sticker catalogue', () => {
  it('has unique ids, valid SVG documents and a category for every sticker', () => {
    const ids = STICKERS.map(sticker => sticker.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const sticker of STICKERS) {
      expect(sticker.name.length).toBeGreaterThan(0);
      expect(sticker.svg.startsWith('<svg')).toBe(true);
      expect(sticker.svg).toContain('viewBox="0 0 120 120"');
      expect(['christmas', 'face', 'food', 'decor', 'cute']).toContain(sticker.category);
    }
  });

  it('has a rich set across five categories', () => {
    expect(STICKERS.length).toBe(99);
    expect(stickersInCategory('christmas')).toHaveLength(42);
    expect(stickersInCategory('cute')).toHaveLength(23);
    expect(stickersInCategory('decor')).toHaveLength(13);
    expect(stickersInCategory('food')).toHaveLength(11);
    expect(stickersInCategory('face')).toHaveLength(10);
    for (const id of ['xmas-tree', 'santa-hat', 'reindeer', 'reindeer-antlers', 'gift', 'candy-cane', 'stocking', 'snowman', 'ornament', 'ornament-gold', 'ornament-blue', 'snowflake', 'bell', 'wreath', 'star-gold', 'gingerbread-man', 'hot-cocoa', 'elf-hat', 'poinsettia', 'candle', 'mitten', 'heart-red', 'sparkle-set', 'flower-pink', 'cloud', 'rainbow', 'balloon', 'butterfly', 'mushroom', 'duck-face', 'cat-face', 'crown', 'bunny-ears', 'cat-ears', 'head-bow']) {
      expect(stickerById(id), id).toBeDefined();
    }
  });

  it('keeps every gradient and filter id unique across the whole catalogue', () => {
    // Inline previews render several stickers into one document; a duplicated
    // id would make url(#...) resolve to the first definition and paint wrong.
    const ids = STICKERS.flatMap(sticker => [...sticker.svg.matchAll(/\sid="([^"]+)"/g)].map(match => match[1]!));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('produces a stable, decodable data URL per sticker', () => {
    const tree = stickerById('xmas-tree')!;
    expect(stickerSvgUrl(tree)).toBe(stickerSvgUrl(tree));
    const decoded = decodeURIComponent(stickerSvgUrl(tree).split(',')[1]!);
    expect(decoded).toContain('<svg');
  });

  it('every Christmas preset sticker exists in the catalogue', () => {
    for (const placed of CHRISTMAS_PRESET.stickers) {
      expect(stickerById(placed.stickerId), placed.stickerId).toBeDefined();
    }
    expect(CHRISTMAS_PRESET.background.startsWith('pattern:')).toBe(true);
  });
});

describe('sanitizePlacedStickers', () => {
  const valid = { instanceId: 'a', stickerId: 'xmas-tree', x: 0.5, y: 0.5, size: 0.2, rotation: 10, flip: false };

  it('keeps valid placements', () => {
    expect(sanitizePlacedStickers([valid])).toEqual([valid]);
  });

  it('drops unknown sticker ids, missing ids and non-numeric geometry', () => {
    expect(sanitizePlacedStickers([
      { ...valid, stickerId: 'no-such-sticker' },
      { ...valid, instanceId: undefined },
      { ...valid, x: '0.5' },
      null,
      'junk'
    ])).toEqual([]);
  });

  it('clamps geometry into the sheet and caps the count', () => {
    const [clamped] = sanitizePlacedStickers([{ ...valid, x: 2, y: -1, size: 9, rotation: 720, flip: 1 }]);
    expect(clamped).toMatchObject({ x: 1, y: 0, size: 0.6, rotation: 360, flip: false });
    const many = Array.from({ length: MAX_STICKERS + 5 }, (_, i) => ({ ...valid, instanceId: `s${i}` }));
    expect(sanitizePlacedStickers(many)).toHaveLength(MAX_STICKERS);
  });

  it('returns [] for non-array input', () => {
    expect(sanitizePlacedStickers(undefined)).toEqual([]);
    expect(sanitizePlacedStickers({ stickers: [] })).toEqual([]);
  });
});

describe('defaultPlacement', () => {
  it('keeps the first placement centred and fans later ones out', () => {
    expect(defaultPlacement(0)).toMatchObject({ x: 0.5, y: 0.5 });
    const spots = new Set(Array.from({ length: 9 }, (_, i) => `${defaultPlacement(i).x},${defaultPlacement(i).y}`));
    expect(spots.size).toBe(9);
  });
});

describe('stickerContainsPoint', () => {
  const placed = { instanceId: 'a', stickerId: 'gift', x: 0.5, y: 0.5, size: 0.2, rotation: 0, flip: false };

  it('hits inside the sticker box and misses outside it', () => {
    expect(stickerContainsPoint(placed, 100, 150, 200, 300)).toBe(true);
    // The generous hit area catches a thumb that lands just past the edge.
    expect(stickerContainsPoint(placed, 78, 150, 200, 300)).toBe(true);
    expect(stickerContainsPoint(placed, 10, 150, 200, 300)).toBe(false);
    expect(stickerContainsPoint(placed, 100, 10, 200, 300)).toBe(false);
  });
});
