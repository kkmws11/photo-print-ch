import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LayoutDefinition, SessionDto } from '@photo-booth/shared';
import { restoreActive } from './BoothPage';

const layout = {
  id: 'strip-3', name: 'Strip', photoCount: 3, orientation: 'portrait',
  width: 600, height: 1800, padding: 0, gap: 0, border: 0, cells: []
} satisfies LayoutDefinition;
const session: SessionDto = {
  id: 'session-1', sessionToken: 'private-token', publicToken: 'share-token',
  eventId: 'event', status: 'created', layoutId: layout.id, layout,
  photoCount: 3, countdown: 7, backgroundColor: '#ffffff', lightingColor: '#ffffff',
  mirror: true, remoteSyncStatus: 'local_only', files: [], finalFileId: null,
  failureReason: null, createdAt: '2026-12-22T00:00:00Z',
  updatedAt: '2026-12-22T00:00:00Z', completedAt: null
};

afterEach(() => vi.unstubAllGlobals());

describe('Restoring booth sessions', () => {
  it('does not hydrate a session rejected by the server', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      error: { code: 'SESSION_AUTH_REQUIRED', message: 'Session access is missing or invalid.' }
    }), { status: 401 })));
    const hydrate = vi.fn();
    await expect(restoreActive({ session, layout }, hydrate)).rejects.toMatchObject({
      code: 'SESSION_AUTH_REQUIRED', status: 401
    });
    expect(hydrate).not.toHaveBeenCalled();
  });

  it('restores a valid session using its private token and ignores superseded restores', async () => {
    const fetch = vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify(session))));
    vi.stubGlobal('fetch', fetch);
    const hydrate = vi.fn();
    await restoreActive({ session, layout }, hydrate);
    expect(fetch).toHaveBeenCalledWith('/api/session/session-1', expect.objectContaining({
      headers: { 'x-session-token': 'private-token' }
    }));
    expect(hydrate).toHaveBeenCalledWith(session, layout, [], 'SHOOTING', [], undefined);
    hydrate.mockClear();
    await restoreActive({ session, layout }, hydrate, () => false);
    expect(hydrate).not.toHaveBeenCalled();
  });

  it('keeps the snapshot when the server is temporarily unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const hydrate = vi.fn();
    await restoreActive({ session, layout }, hydrate);
    expect(hydrate).toHaveBeenCalledWith(session, layout, [], 'SHOOTING', [], undefined);
  });
});
