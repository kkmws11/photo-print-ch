import type { LayoutDefinition } from '@photo-booth/shared';

const safeAspect = (value: number, fallback: number) => (Number.isFinite(value) && value > 0 ? value : fallback);

/** Aspect ratio (width / height) of the whole composed strip. */
export const layoutAspect = (layout: LayoutDefinition) => safeAspect(layout.width / layout.height, 3 / 4);

/**
 * Aspect ratio (width / height) of a single layout slot.
 *
 * A cell stores its geometry as fractions of the layout canvas, so the usable
 * aspect of a slot is the cell fraction scaled by the canvas itself. The camera
 * crops the preview to this ratio and the composer fills the exact same pixel
 * box, which is what keeps the framing identical from capture through to the
 * final photo. Returning the raw `cell.width / cell.height` instead would make
 * the guest pose against a different framing than the one they receive.
 */
export const layoutCellAspect = (layout: LayoutDefinition, index: number) => {
  const cell = layout.cells[Math.min(Math.max(index, 0), Math.max(0, layout.cells.length - 1))];
  if (!cell) return layoutAspect(layout);
  return safeAspect((cell.width * layout.width) / (cell.height * layout.height), layoutAspect(layout));
};

/**
 * The crop rectangle that fills a slot with the photo, keeping the framing
 * centred. The booth has no manual zoom or pan: the camera already crops to
 * the slot's aspect while it shoots, so the composer only has to fill the same
 * box again.
 */
export const coverCrop = (
  sourceWidth: number,
  sourceHeight: number,
  targetAspect: number
) => {
  const sourceAspect = sourceWidth / sourceHeight;
  let width = sourceWidth;
  let height = sourceHeight;
  if (sourceAspect > targetAspect) width = sourceHeight * targetAspect;
  else if (sourceAspect < targetAspect) height = sourceWidth / targetAspect;

  const x = Math.max(0, (sourceWidth - width) / 2);
  const y = Math.max(0, (sourceHeight - height) / 2);
  return { x, y, width, height };
};
