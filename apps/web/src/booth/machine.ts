import type { BoothState } from '@photo-booth/shared';
/**
 * The booth has no separate setup screen any more: pressing Start opens the
 * camera, and the layout and countdown live in the camera's side panel. The
 * `SETUP` and `*_SELECTION` states are kept so an older session that was saved
 * mid-setup still restores onto the camera instead of erroring.
 */
export const transitions: Readonly<Record<BoothState, readonly BoothState[]>> = {
  HOME: ['SHOOTING', 'SETUP', 'IDLE', 'RESET'],
  SETUP: ['SHOOTING', 'CAMERA_READY', 'REVIEW', 'PHOTO_REVIEW', 'HOME', 'IDLE', 'RESET', 'LAYOUT_SELECTION'],
  SHOOTING: ['REVIEW', 'HOME', 'RESET', 'PHOTO_REVIEW', 'COUNTDOWN', 'CAPTURING', 'PROCESSING', 'CAMERA_READY'],
  REVIEW: ['SHOOTING', 'EDIT', 'HOME', 'RESET', 'CAMERA_READY', 'EDITING', 'PHOTO_REVIEW'],
  EDIT: ['RESULT', 'REVIEW', 'HOME', 'RESET', 'COMPOSING', 'DOWNLOAD', 'EDITING'],
  RESULT: ['HOME', 'RESET', 'IDLE', 'COMPLETED', 'DOWNLOAD'],
  IDLE: ['SHOOTING', 'LAYOUT_SELECTION', 'SETUP', 'HOME', 'RESET'],
  LAYOUT_SELECTION: ['LIGHT_SELECTION', 'SETUP', 'IDLE', 'RESET', 'SHOOTING'],
  LIGHT_SELECTION: ['COUNTDOWN_SELECTION', 'SETUP', 'LAYOUT_SELECTION', 'RESET', 'SHOOTING'],
  COUNTDOWN_SELECTION: ['CAMERA_READY', 'SHOOTING', 'SETUP', 'LIGHT_SELECTION', 'RESET'],
  CAMERA_READY: ['COUNTDOWN', 'PHOTO_REVIEW', 'SHOOTING', 'REVIEW', 'HOME', 'RESET'],
  COUNTDOWN: ['CAPTURING', 'CAMERA_READY', 'SHOOTING', 'REVIEW', 'PHOTO_REVIEW', 'RESET'],
  CAPTURING: ['PROCESSING', 'COUNTDOWN', 'CAMERA_READY', 'SHOOTING', 'REVIEW', 'PHOTO_REVIEW', 'RESET'],
  PROCESSING: ['COUNTDOWN', 'PHOTO_REVIEW', 'CAMERA_READY', 'SHOOTING', 'REVIEW', 'RESET'],
  PHOTO_REVIEW: ['CAMERA_READY', 'SHOOTING', 'EDITING', 'EDIT', 'REVIEW', 'RESET'],
  EDITING: ['COMPOSING', 'RESULT', 'DOWNLOAD', 'EDIT', 'PHOTO_REVIEW', 'REVIEW', 'RESET'],
  COMPOSING: ['DOWNLOAD', 'EDITING', 'RESULT', 'EDIT', 'RESET'],
  DOWNLOAD: ['COMPLETED', 'RESULT', 'HOME', 'IDLE', 'RESET'],
  COMPLETED: ['RESET', 'HOME', 'IDLE'],
  RESET: ['IDLE', 'HOME', 'LAYOUT_SELECTION', 'SETUP', 'SHOOTING']
};
export const canTransition = (from: BoothState, to: BoothState) => {
  if (from === to) return true;
  return Boolean(transitions[from]?.includes(to));
};
