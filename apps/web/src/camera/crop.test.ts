import { describe, expect, it } from 'vitest';
import catalog from '../../../../assets/catalog.json';
import { layoutAspect, layoutCellAspect, coverCrop } from './crop';
import type { LayoutDefinition } from '@photo-booth/shared';

const layouts = catalog.layouts as LayoutDefinition[];

/** The exact pixel box `renderComposition` fills for a given slot. */
const composerCellBox = (layout: LayoutDefinition, index: number) => {
  const cell = layout.cells[index]!;
  return {
    width: cell.width * layout.width,
    height: cell.height * layout.height
  };
};

describe('the booth layout', () => {
  it('offers one layout: four photos stacked in a vertical strip', () => {
    // The booth took the layout picker away, so the catalogue holds exactly one
    // layout and it has to be the vertical four-shot strip.
    expect(layouts).toHaveLength(1);
    expect(layouts[0]!.id).toBe('layout-4strip');
    expect(layouts[0]!.photoCount).toBe(4);
    expect(layouts[0]!.orientation).toBe('portrait');
    expect(layouts[0]!.cells).toHaveLength(4);
  });

  it('stacks every slot below the one above it', () => {
    const cells = layouts[0]!.cells;
    for (let index = 1; index < cells.length; index += 1) {
      expect(cells[index]!.y).toBeGreaterThan(cells[index - 1]!.y);
    }
  });
});

describe('layoutCellAspect', () => {
  it('matches the pixel box the composer fills, for every catalog layout and slot', () => {
    // Regression guard: the camera used to crop to the raw cell fraction while
    // the composer filled the scaled pixel box, so guests were framed against a
    // different shape than the photo they received.
    for (const layout of layouts) {
      for (let index = 0; index < layout.cells.length; index++) {
        const box = composerCellBox(layout, index);
        const expected = box.width / box.height;
        expect(layoutCellAspect(layout, index)).toBeCloseTo(expected, 6);
      }
    }
  });

  it('differs from the raw cell fraction, proving the scaling matters', () => {
    const strip = layouts[0]!;
    const cell = strip.cells[0]!;
    expect(layoutCellAspect(strip, 0)).not.toBeCloseTo(cell.width / cell.height, 3);
  });

  it('clamps out-of-range indexes to the nearest slot', () => {
    const layout = layouts[0]!;
    const first = layoutCellAspect(layout, 0);
    expect(layoutCellAspect(layout, -5)).toBeCloseTo(first, 6);
    expect(layoutCellAspect(layout, 99)).toBeCloseTo(
      layoutCellAspect(layout, layout.cells.length - 1),
      6
    );
  });

  it('falls back to the strip aspect when the layout has no cells', () => {
    const empty = { ...layouts[0]!, cells: [] };
    expect(layoutCellAspect(empty, 0)).toBeCloseTo(layoutAspect(empty), 6);
  });

  it('ignores degenerate canvas sizes instead of returning NaN or Infinity', () => {
    const broken = { ...layouts[0]!, width: 0, height: 0 };
    expect(Number.isFinite(layoutAspect(broken))).toBe(true);
    expect(layoutAspect(broken)).toBeCloseTo(3 / 4, 6);
    expect(Number.isFinite(layoutCellAspect(broken, 0))).toBe(true);
  });
});

describe('layoutAspect', () => {
  it('reports the orientation ratio of the composed strip', () => {
    expect(layoutAspect(layouts[0]!)).toBeCloseTo(layouts[0]!.width / layouts[0]!.height, 6);
  });
});

describe('capture and composition agree end to end', () => {
  it('captures a full-bleed frame that needs no further cropping to fill the slot', () => {
    for (const layout of layouts) {
      for (let index = 0; index < layout.cells.length; index++) {
        const aspect = layoutCellAspect(layout, index);
        const box = composerCellBox(layout, index);

        // A typical 16:9 camera sensor.
        const camera = { width: 1920, height: 1080 };
        const capture = coverCrop(camera.width, camera.height, aspect);

        // The capture is written to a canvas of this aspect...
        const captured = { width: camera.width, height: Math.round(camera.width / aspect) };
        // ...and the composer then crops that capture into the slot.
        const placed = coverCrop(captured.width, captured.height, box.width / box.height);

        // Identical ratios means the whole captured frame survives: no pixels
        // are silently trimmed between the shooting step and the final photo.
        // `captureFrame` rounds its canvas height to whole pixels, so allow a
        // sub-pixel tolerance; the previous bug trimmed hundreds of pixels.
        expect(Math.abs(placed.width - captured.width)).toBeLessThanOrEqual(1);
        expect(Math.abs(placed.height - captured.height)).toBeLessThanOrEqual(1);
        expect(capture.width).toBeGreaterThan(0);
        expect(capture.height).toBeGreaterThan(0);
      }
    }
  });

  it('keeps the crop centred, because there is no manual pan', () => {
    const crop = coverCrop(1920, 1080, 3 / 4);
    expect(crop.x + crop.width / 2).toBeCloseTo(960, 6);
    expect(crop.y + crop.height / 2).toBeCloseTo(540, 6);
  });
});
