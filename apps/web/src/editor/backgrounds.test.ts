import { describe, expect, it } from 'vitest';
import {
  decodePattern,
  defaultPattern,
  encodePattern,
  INK_COLORS,
  PAPER_COLORS,
  PATTERN_PRESETS,
  PATTERN_SHAPES,
  patternPreviewCss,
  SIZES,
  SOLID_COLORS,
  type PatternShape
} from './backgrounds';

describe('background patterns', () => {
  it('offers the 9 distinct patterns for the booth', () => {
    expect(PATTERN_SHAPES.map(shape => shape.id)).toEqual([
      'stars',
      'hearts',
      'gingham',
      'stripes-v',
      'stripes-h',
      'rainbow-v',
      'pastel-h',
      'polka',
      'grid'
    ]);
  });

  it('provides ready-to-use default presets for guests', () => {
    expect(PATTERN_PRESETS.length).toBeGreaterThanOrEqual(10);
    for (const preset of PATTERN_PRESETS) {
      if (preset.spec) {
        expect(decodePattern(preset.value)).toEqual(preset.spec);
      } else {
        expect(preset.value).toMatch(/^#[0-9a-f]{6}$/i);
      }
    }
  });

  it('round-trips all pattern shapes so a reload keeps the guest choice', () => {
    const shapes: PatternShape[] = [
      'stars',
      'hearts',
      'gingham',
      'stripes-v',
      'stripes-h',
      'rainbow-v',
      'pastel-h',
      'polka',
      'grid'
    ];
    for (const shape of shapes) {
      const spec = { shape, ink: '#be185d', paper: '#fffbeb', size: 44 };
      expect(decodePattern(encodePattern(spec))).toEqual(spec);
    }
  });

  it('survives a session snapshot as a plain slug-safe string', () => {
    const value = encodePattern(defaultPattern());
    // It travels through the session's backgroundColor field.
    expect(value).not.toMatch(/[^a-z0-9:#-]/i);
    expect(value.startsWith('pattern:')).toBe(true);
  });

  it('rejects anything it cannot paint, so a bad value cannot reach the canvas', () => {
    expect(decodePattern('#ffffff')).toBeNull();
    expect(decodePattern('')).toBeNull();
    expect(decodePattern(null)).toBeNull();
    expect(decodePattern('pattern:zigzag:#000:#fff:20')).toBeNull();
    expect(decodePattern('pattern:grid:red:#fff:20')).toBeNull();
    expect(decodePattern('pattern:grid:#000:#fff:20')).toBeNull();
    // A truncated value from an older build must not half-apply.
    expect(decodePattern('pattern:grid:#000')).toBeNull();
  });

  it('clamps density to something printable', () => {
    expect(decodePattern('pattern:grid:#000000:#ffffff:4')).toBeNull();
    expect(decodePattern('pattern:grid:#000000:#ffffff:400')).toBeNull();
    expect(decodePattern('pattern:grid:#000000:#ffffff:20')?.size).toBe(20);
  });

  it('keeps every offered colour a real hex value', () => {
    for (const list of [INK_COLORS, PAPER_COLORS, SOLID_COLORS]) {
      for (const entry of list) expect(entry.value, entry.name).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it('gives every density a label the guest can read', () => {
    expect(SIZES.map(size => size.name)).toEqual(['ถี่', 'กลาง', 'โปร่ง']);
  });

  it('previews the polka sheet with mixed dot sizes, so the swatch matches the print', () => {
    const css = patternPreviewCss({
      shape: 'polka',
      ink: '#be185d',
      paper: '#fffbeb',
      size: 28
    });
    // The polka swatch is the encoded SVG tile, like the stars and hearts ones.
    const svg = decodeURIComponent(css.match(/^url\("data:image\/svg\+xml,(.+)"\)/)?.[1] ?? '');
    expect(svg).toContain('#be185d');
    expect(svg).toContain('#fffbeb');
    // Two dot sizes in the swatch, because the painter mixes them: a guest must
    // see the small-and-large mix here before choosing the pattern.
    const radii = [...svg.matchAll(/r="([\d.]+)"/g)].map(match => Number(match[1]));
    expect(new Set(radii).size).toBeGreaterThanOrEqual(3);
  });

  it('previews differ between distinct shapes for the same colours', () => {
    const base = { ink: '#18181b', paper: '#ffffff', size: 28 };
    expect(patternPreviewCss({ ...base, shape: 'stars' })).not.toBe(
      patternPreviewCss({ ...base, shape: 'polka' })
    );
    expect(patternPreviewCss({ ...base, shape: 'hearts' })).not.toBe(
      patternPreviewCss({ ...base, shape: 'stars' })
    );
    expect(patternPreviewCss({ ...base, shape: 'gingham' })).not.toBe(
      patternPreviewCss({ ...base, shape: 'grid' })
    );
  });
});
