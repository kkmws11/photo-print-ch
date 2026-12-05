import { getPublicFrames, type FrameCell, type FrameOverlayDto } from './api';

export interface FrameOverlay {
  /** Stable id used in the store and in the admin studio. */
  id: string;
  /** Thai display name shown in the picker. */
  name: string;
  /** URL of the transparent artwork PNG (served by the booth server). */
  src: string;
  /** Where the four photos go, normalized 0..1 of the strip. */
  cells: FrameCell[];
}
export interface FrameCatalog { frames: FrameOverlay[]; }
let framesPromise: Promise<FrameCatalog> | undefined;
/**
 * Admin-authored overlay frames, fetched from the booth server. Guests pick
 * from enabled frames only, so an empty or failed catalog simply hides the
 * picker section until the operator uploads one.
 */
export const loadFrames = (): Promise<FrameCatalog> => {
  framesPromise ??= getPublicFrames()
    .then(({ frames }): FrameCatalog => ({
      frames: frames.map((frame: FrameOverlayDto) => ({
        id: frame.id,
        name: frame.name,
        src: frame.fileUrl,
        cells: frame.cells
      }))
    }))
    .catch(() => ({ frames: [] }));
  return framesPromise;
};
export const getFrameById = async (id: string): Promise<FrameOverlay | null> => {
  const catalog = await loadFrames();
  return catalog.frames.find(frame => frame.id === id) ?? null;
};
