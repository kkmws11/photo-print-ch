import { describe, expect, it } from 'vitest';
import {
  clampCell,
  chromaKey,
  despeckle,
  evenCells,
  findWindows,
  sampleDominantGreen,
  type CellRect
} from './frameStudio';

/** Node has no ImageData; a minimal stand-in is enough for the pure logic. */
class FakeImageData {
  data: Uint8ClampedArray;
  width: number;
  height: number;
  constructor(data: Uint8ClampedArray, width: number, height: number) {
    this.data = data;
    this.width = width;
    this.height = height;
  }
}
(globalThis as unknown as { ImageData: typeof FakeImageData }).ImageData = FakeImageData;

/** 64×128 artwork: black border, magenta heart stroke, four green windows. */
const makeArtwork = () => {
  const width = 64;
  const height = 128;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let p = 0; p < width * height; p += 1) {
    data[p * 4] = 10; data[p * 4 + 1] = 10; data[p * 4 + 2] = 10; data[p * 4 + 3] = 255;
  }
  const fillWindow = (y0: number, y1: number) => {
    for (let y = y0; y < y1; y += 1) {
      for (let x = 4; x < width - 4; x += 1) {
        const i = (y * width + x) * 4;
        data[i] = 6; data[i + 1] = 250; data[i + 2] = 2; data[i + 3] = 255;
      }
    }
  };
  fillWindow(8, 36);
  fillWindow(42, 66);
  fillWindow(76, 100);
  fillWindow(108, 124);
  return new FakeImageData(data, width, height) as unknown as ImageData;
};

describe('frame studio chroma key', () => {
  it('finds the dominant green of chroma artwork', () => {
    const key = sampleDominantGreen(makeArtwork());
    expect(key).not.toBeNull();
    expect(key![1]).toBeGreaterThan(200);
    expect(key![0]).toBeLessThan(80);
    expect(key![2]).toBeLessThan(80);
  });

  it('keys the windows out and keeps the artwork', () => {
    const source = makeArtwork();
    const keyed = chromaKey(source, [6, 250, 2], 90);
    // Window interior is transparent, black border survives.
    const windowPixel = (12 * source.width + 32) * 4;
    const borderPixel = (0 * source.width + 0) * 4;
    expect(keyed.data[windowPixel + 3]).toBe(0);
    expect(keyed.data[borderPixel + 3]).toBe(255);
  });

  it('despeckle drops a tiny opaque island but not the frame', () => {
    const source = makeArtwork();
    const keyed = chromaKey(source, [6, 250, 2], 90);
    // Add one stray opaque green speck in the middle of a window.
    const speck = (24 * source.width + 32) * 4;
    keyed.data[speck] = 6; keyed.data[speck + 1] = 250; keyed.data[speck + 2] = 2; keyed.data[speck + 3] = 255;
    const cleaned = despeckle(keyed, 10);
    expect(cleaned.data[speck + 3]).toBe(0);
    // The artwork border must stay opaque.
    const border = (0 * source.width + 0) * 4;
    expect(cleaned.data[border + 3]).toBe(255);
  });

  it('detects the four windows and reports their geometry', () => {
    const source = makeArtwork();
    const keyed = chromaKey(source, [6, 250, 2], 90);
    const windows = findWindows(keyed);
    expect(windows).toHaveLength(4);
    expect(windows[0]!.y).toBeLessThan(windows[1]!.y);
    expect(windows[1]!.y).toBeLessThan(windows[2]!.y);
    expect(windows[2]!.y).toBeLessThan(windows[3]!.y);
    expect(windows[0]!.width).toBeGreaterThan(0.8);
    expect(windows[0]!.height).toBeLessThan(0.3);
  });

  it('falls back to the even layout when nothing is keyed', () => {
    const solid = new FakeImageData(new Uint8ClampedArray(64 * 128 * 4).fill(255), 64, 128) as unknown as ImageData;
    const windows = findWindows(solid);
    expect(windows).toEqual(evenCells());
  });
});

describe('clampCell', () => {
  it('keeps every rect inside the strip', () => {
    expect(clampCell({ x: -0.2, y: 2, width: 0.5, height: 0.5 })).toEqual({ x: 0, y: 0.5, width: 0.5, height: 0.5 });
  });
});

describe('evenCells', () => {
  it('mirrors the 4-strip layout rhythm', () => {
    const cells: CellRect[] = evenCells();
    expect(cells).toHaveLength(4);
    expect(cells[0]!.y).toBeCloseTo(0.02);
    expect(cells[3]!.y).toBeCloseTo(0.755);
  });
});
