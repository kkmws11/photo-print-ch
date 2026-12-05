import { describe, expect, it } from 'vitest';
import {
  MAX_SLOT_FRAMES,
  MIN_SLOT_FRAMES,
  SAMPLE_INTERVAL_MS,
  cellVideoDimensions,
  chooseVideoMimeType,
  stripTimeline
} from './stripVideo';

describe('video MIME selection', () => {
  it('prefers MP4 when the browser supports it for mobile compatibility', () => {
    const supported = new Set(['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4;codecs=avc1.42E01E', 'video/mp4']);
    expect(chooseVideoMimeType(type => supported.has(type))).toBe('video/mp4;codecs=avc1.42E01E');
  });

  it('falls back down the list when MP4 is unavailable', () => {
    expect(chooseVideoMimeType(type => type === 'video/webm;codecs=vp9')).toBe('video/webm;codecs=vp9');
    expect(chooseVideoMimeType(type => type === 'video/webm')).toBe('video/webm');
    expect(chooseVideoMimeType(type => type === 'video/mp4')).toBe('video/mp4');
  });

  it('returns null when nothing is supported', () => {
    expect(chooseVideoMimeType(() => false)).toBeNull();
  });
});

describe('video cell dimensions', () => {
  it('derives height from the cell aspect', () => {
    expect(cellVideoDimensions(4 / 3)).toEqual({ width: 252, height: Math.round(252 / (4 / 3)) });
    expect(cellVideoDimensions(1)).toEqual({ width: 252, height: 252 });
    expect(cellVideoDimensions(Number.NaN)).toEqual(cellVideoDimensions(4 / 3));
    expect(cellVideoDimensions(0)).toEqual(cellVideoDimensions(4 / 3));
  });
});

describe('strip timeline planning', () => {
  it('uses the longest cell as the total length and loops every cell', () => {
    const plan = stripTimeline([3, 5, 0, 2]);
    expect(plan.steps).toBe(5);
    expect(plan.frameAt(0, 0)).toBe(0);
    expect(plan.frameAt(0, 3)).toBe(0); // wraps: 3 % 3
    expect(plan.frameAt(0, 4)).toBe(1); // wraps: 4 % 3
    expect(plan.frameAt(1, 4)).toBe(4);
    expect(plan.frameAt(2, 0)).toBe(-1); // empty cell paints nothing
    expect(plan.frameAt(3, 4)).toBe(0); // wraps: 4 % 2
  });

  it('returns zero steps when no cell captured anything', () => {
    expect(stripTimeline([]).steps).toBe(0);
    expect(stripTimeline([0, 0]).steps).toBe(0);
  });
});

describe('video frame budget', () => {
  it('keeps the per-cell frame cap modest', () => {
    expect(MAX_SLOT_FRAMES).toBeGreaterThan(MIN_SLOT_FRAMES);
    expect(MIN_SLOT_FRAMES).toBe(2);
    expect(MAX_SLOT_FRAMES * SAMPLE_INTERVAL_MS).toBeLessThanOrEqual(6_000);
  });
});
