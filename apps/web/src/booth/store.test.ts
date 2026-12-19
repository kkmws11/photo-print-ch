import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LayoutDefinition, SessionDto } from '@photo-booth/shared';
import * as api from '../api';
import { useBoothStore } from './store';

vi.mock('../api');

describe('BoothStore unit tests (BUG-01, BUG-03, BUG-04, BUG-05)', () => {
  const mockLayout: LayoutDefinition = {
    id: 'strip-3',
    name: '3 Shots Strip',
    photoCount: 3,
    orientation: 'portrait',
    width: 600,
    height: 1800,
    padding: 20,
    gap: 20,
    border: 0,
    cells: [
      { x: 0.1, y: 0.1, width: 0.8, height: 0.25 },
      { x: 0.1, y: 0.4, width: 0.8, height: 0.25 },
      { x: 0.1, y: 0.7, width: 0.8, height: 0.25 }
    ]
  };

  const mockSession: SessionDto = {
    id: 's_123',
    sessionToken: 'token_123',
    publicToken: 'pub_123',
    eventId: 'evt_1',
    status: 'created',
    layoutId: 'strip-3',
    layout: mockLayout,
    photoCount: 3,
    countdown: 7,
    backgroundColor: '#ffc4d6',
    lightingColor: '#ffffff',
    mirror: false,
    remoteSyncStatus: 'local_only',
    files: [],
    finalFileId: null,
    failureReason: null,
    createdAt: '2026-09-25T12:00:00Z',
    updatedAt: '2026-09-25T12:00:00Z',
    completedAt: null
  };

  beforeEach(() => {
    vi.clearAllMocks();
    useBoothStore.getState().reset();
  });

  it('BUG-04: start() applies server config defaults before creating session', async () => {
    vi.mocked(api.getConfig).mockResolvedValueOnce({
      event: { id: 'evt_1', name: 'Party' },
      camera: { resolution: '1920x1080', mirror: false, defaultDeviceId: 'cam1' },
      countdown: [7, 10],
      qrDownload: true,
      sound: true,
      defaultLayout: 'strip-3',
      defaultBackground: '#e9ddff',
      retentionHours: 24
    });

    vi.mocked(api.createSession).mockResolvedValueOnce({
      ...mockSession,
      countdown: 7,
      backgroundColor: '#e9ddff',
      mirror: false
    });

    await useBoothStore.getState().start(mockLayout);

    expect(api.createSession).toHaveBeenCalledWith(mockLayout, 7, '#e9ddff', '#ffffff', false);
    const state = useBoothStore.getState();
    expect(state.countdown).toBe(7);
    expect(state.backgroundColor).toBe('#e9ddff');
    expect(state.mirror).toBe(false);
    expect(state.state).toBe('SHOOTING');
  });

  it('BUG-01: selectCameraLayout() sets error and returns false on API rejection', async () => {
    useBoothStore.setState({ session: mockSession, state: 'CAMERA_READY', photos: [] });
    vi.mocked(api.patchSession).mockRejectedValueOnce(new Error('Network error on patch'));

    const result = await useBoothStore.getState().selectCameraLayout(mockLayout);

    const state = useBoothStore.getState();
    expect(result).toBe(false);
    expect(state.error).toBe('Network error on patch');
    expect(state.state).toBe('CAMERA_READY');
    expect(state.busy).toBe(false);
  });

  it('BUG-03: replacePhoto() cleanly replaces target index without reordering', () => {
    const photo1 = {
      id: 'p1',
      index: 0,
      localUrl: 'blob:p1',
      width: 1920,
      height: 1080,
    };
    const photo2 = {
      id: 'p2',
      index: 1,
      localUrl: 'blob:p2',
      width: 1920,
      height: 1080,
    };
    const photo3 = {
      id: 'p3',
      index: 2,
      localUrl: 'blob:p3',
      width: 1920,
      height: 1080,
    };

    useBoothStore.setState({
      session: mockSession,
      layout: mockLayout,
      photos: [photo1, photo2, photo3],
      retakeIndex: 1
    });

    const retakenPhoto2 = {
      id: 'p2_new',
      index: 1,
      localUrl: 'blob:p2_new',
      width: 1920,
      height: 1080,
    };

    useBoothStore.getState().replacePhoto(1, retakenPhoto2);

    const photos = useBoothStore.getState().photos;
    expect(photos).toHaveLength(3);
    expect(photos[0]?.id).toBe('p1');
    expect(photos[1]?.id).toBe('p2_new');
    expect(photos[2]?.id).toBe('p3');
    expect(useBoothStore.getState().retakeIndex).toBeNull();
    expect(useBoothStore.getState().selectedReviewPhotoId).toBe('p2_new');
    expect(useBoothStore.getState().retakenIndices).toEqual([1]);
  });

  it('limits retakes by tracking retaken indices and resets on clearPhotos', () => {
    useBoothStore.setState({ retakenIndices: [0] });
    expect(useBoothStore.getState().retakenIndices).toContain(0);

    // clearPhotos resets retake quota
    useBoothStore.getState().clearPhotos();
    expect(useBoothStore.getState().retakenIndices).toEqual([]);
  });

  it('selectCameraLayout() swaps the layout without leaving the camera', async () => {
    // There is no setup screen any more, so changing the layout is a camera-side
    // action: it must persist and keep the guest on the same screen.
    useBoothStore.setState({ session: mockSession, state: 'SHOOTING', photos: [] });
    const other = { ...mockLayout, id: 'layout-2v', name: 'Two Vertical' };
    vi.mocked(api.patchSession).mockResolvedValueOnce({ ...mockSession, layoutId: other.id });

    const ok = await useBoothStore.getState().selectCameraLayout(other);

    expect(ok).toBe(true);
    expect(api.patchSession).toHaveBeenCalledWith(
      mockSession,
      expect.objectContaining({ layoutId: other.id, photoCount: other.photoCount })
    );
    expect(useBoothStore.getState().layout?.id).toBe(other.id);
    expect(useBoothStore.getState().state).toBe('SHOOTING');
  });

  it('refuses to change the layout once a photo has been taken', async () => {
    useBoothStore.setState({
      session: mockSession,
      state: 'SHOOTING',
      photos: [{ id: 'p1', index: 0, localUrl: 'blob:x', width: 100, height: 100 }]
    });

    const ok = await useBoothStore.getState().selectCameraLayout(mockLayout);

    expect(ok).toBe(false);
    expect(api.patchSession).not.toHaveBeenCalled();
    expect(useBoothStore.getState().error).toBeTruthy();
  });

  it('adds a sticker, duplicates it offset, and undoes the duplicate', () => {
    const state = useBoothStore.getState();
    const id = state.addSticker('xmas-tree');
    expect(id).toBeTruthy();
    expect(useBoothStore.getState().stickers).toHaveLength(1);
    expect(useBoothStore.getState().selectedStickerId).toBe(id);

    const copyId = useBoothStore.getState().duplicateSticker(id!);
    expect(copyId).toBeTruthy();
    expect(copyId).not.toBe(id);
    const [original, copy] = useBoothStore.getState().stickers;
    expect(copy!.stickerId).toBe('xmas-tree');
    expect(copy!.x).toBeCloseTo(original!.x + 0.08, 6);
    expect(useBoothStore.getState().selectedStickerId).toBe(copyId);

    useBoothStore.getState().undoStickers();
    expect(useBoothStore.getState().stickers).toHaveLength(1);
  });

  it('refuses to duplicate an unknown sticker', () => {
    expect(useBoothStore.getState().duplicateSticker('no-such-instance')).toBeNull();
    expect(useBoothStore.getState().stickers).toHaveLength(0);
  });

  it('recordStickerHistory snapshots the arrangement so one undo restores a whole gesture', () => {
    const id = useBoothStore.getState().addSticker('xmas-tree')!;
    const before = { ...useBoothStore.getState().stickers[0]! };

    // A handle drag: snapshot the pre-gesture arrangement once, then apply
    // the live updates with history off (as the drag does on every frame).
    useBoothStore.getState().recordStickerHistory();
    useBoothStore.getState().updateSticker(id, { size: 0.4 }, false);
    useBoothStore.getState().updateSticker(id, { rotation: 30 }, false);

    expect(useBoothStore.getState().stickers).toHaveLength(1);
    expect(useBoothStore.getState().stickers[0]!.size).toBe(0.4);
    expect(useBoothStore.getState().stickers[0]!.rotation).toBe(30);
    // addSticker already pushed the empty pre-add state; the gesture adds one
    // more snapshot on top of it.
    expect(useBoothStore.getState().stickerHistory).toHaveLength(2);

    // A single undo restores the whole gesture, not just its last step.
    useBoothStore.getState().undoStickers();
    const restored = useBoothStore.getState().stickers[0]!;
    expect(restored.size).toBe(before.size);
    expect(restored.rotation).toBe(before.rotation);
    expect(useBoothStore.getState().stickerHistory).toHaveLength(1);
  });

  it('recordStickerHistory is a no-op with no stickers placed', () => {
    useBoothStore.getState().recordStickerHistory();
    expect(useBoothStore.getState().stickerHistory).toHaveLength(0);
  });

});
