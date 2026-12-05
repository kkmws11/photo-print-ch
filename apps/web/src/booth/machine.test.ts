import { describe, expect, it } from 'vitest';
import { canTransition, transitions } from './machine';

describe('booth state machine', () => {
  it('supports the new simplified user flow', () => {
    // Start opens the camera directly: there is no setup screen in between.
    const newFlow = ['HOME', 'SHOOTING', 'REVIEW', 'EDIT', 'RESULT', 'HOME'] as const;
    for (let i = 0; i < newFlow.length - 1; i++) {
      expect(canTransition(newFlow[i]!, newFlow[i + 1]!)).toBe(true);
    }
  });

  it('opens the camera straight from the kiosk home', () => {
    expect(canTransition('HOME', 'SHOOTING')).toBe(true);
    expect(canTransition('IDLE', 'SHOOTING')).toBe(true);
    expect(canTransition('RESET', 'SHOOTING')).toBe(true);
  });

  it('restores a session saved on an older setup screen onto the camera', () => {
    // A session that was mid-setup when the setup screen was removed must still
    // land somewhere the guest can keep shooting.
    for (const legacy of ['SETUP', 'LAYOUT_SELECTION', 'LIGHT_SELECTION', 'COUNTDOWN_SELECTION'] as const) {
      expect(canTransition(legacy, 'SHOOTING'), legacy).toBe(true);
    }
  });

  it('supports the legacy user flow', () => {
    const flow = [
      'IDLE', 'LAYOUT_SELECTION', 'LIGHT_SELECTION', 'COUNTDOWN_SELECTION',
      'CAMERA_READY', 'COUNTDOWN', 'CAPTURING', 'PROCESSING',
      'PHOTO_REVIEW', 'EDITING', 'COMPOSING', 'DOWNLOAD', 'COMPLETED', 'RESET'
    ] as const;
    for (let i = 0; i < flow.length - 1; i++) {
      expect(canTransition(flow[i]!, flow[i + 1]!)).toBe(true);
    }
  });

  it('rejects skipped steps', () => {
    // HOME -> SHOOTING used to be rejected because the guest had to pass through
    // the setup screen first. That screen is gone, so skipping the camera is
    // still a rejected jump: you cannot land on a shot without capturing.
    expect(canTransition('HOME', 'REVIEW')).toBe(false);
    expect(canTransition('HOME', 'EDIT')).toBe(false);
    expect(canTransition('REVIEW', 'RESULT')).toBe(false);
    expect(canTransition('IDLE', 'CAMERA_READY')).toBe(false);
    expect(canTransition('PHOTO_REVIEW', 'DOWNLOAD')).toBe(false);
  });

  it('allows safe retries and retakes', () => {
    expect(canTransition('PROCESSING', 'CAMERA_READY')).toBe(true);
    expect(canTransition('PHOTO_REVIEW', 'CAMERA_READY')).toBe(true);
    expect(canTransition('REVIEW', 'SHOOTING')).toBe(true);
    expect(canTransition('SHOOTING', 'REVIEW')).toBe(true);
    expect(Object.keys(transitions)).toHaveLength(20);
  });
});
