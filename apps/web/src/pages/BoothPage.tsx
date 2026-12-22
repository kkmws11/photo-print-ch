import type { BoothState, CapturedPhoto, LayoutDefinition, SessionDto } from '@photo-booth/shared';
import { brandingLogoUrls, brandingText } from '@photo-booth/shared';
import { useEffect, useMemo, useState } from 'react';
import type React from 'react';
import * as api from '../api';
import { Toast } from '../components/Toast';
import { useBoothStore } from '../booth/store';
import { Btn } from '../booth/ui';
import { CameraReady } from '../booth/CameraReady';
import { Review } from '../booth/Review';
import { CanvasEditor } from '../editor/CanvasEditor';
import { DownloadScreen } from '../booth/DownloadScreen';
import { loadCatalog } from '../catalog';
import { DisplayPairButton } from '../display/DisplayPairButton';
import { restoreDisplayLink, setDisplayScreen, setResultQr, setResultPhotos, setReviewSlideshow, type DisplayScreen } from '../display/link';
import { buildShareUrl } from '../booth/shareUrl';
import type { PlacedSticker } from '../editor/stickers';

const EMPTY_PHOTOS: CapturedPhoto[] = [];

const displayScreenFor = (state: BoothState): DisplayScreen => {
  if (state === 'SHOOTING' || ['SETUP', 'CAMERA_READY', 'COUNTDOWN', 'CAPTURING', 'PROCESSING', 'LAYOUT_SELECTION', 'LIGHT_SELECTION', 'COUNTDOWN_SELECTION'].includes(state)) return 'camera';
  if (state === 'EDIT' || state === 'EDITING' || state === 'COMPOSING') return 'edit';
  if (state === 'REVIEW' || state === 'PHOTO_REVIEW') return 'review';
  if (state === 'RESULT' || state === 'DOWNLOAD' || state === 'COMPLETED') return 'result';
  return 'idle';
};

type ActiveSession = { session: SessionDto; layout: LayoutDefinition; photos?: CapturedPhoto[]; state?: BoothState; retakenIndices?: number[]; stickers?: PlacedSticker[] };

export const restoreActive = async (value: ActiveSession, hydrate: (session: SessionDto, layout: LayoutDefinition, photos: CapturedPhoto[], state: BoothState, retakenIndices?: number[], stickers?: PlacedSticker[]) => void, isCurrent = () => true) => {
  let session = value.session;
  try {
    session = await api.getSession(session.id, session.sessionToken ?? session.publicToken);
  } catch (error) {
    if (api.isSessionAccessError(error)) throw error;
    // Keep the local snapshot if the API is temporarily unavailable.
  }
  if (!isCurrent()) return;

  let layout = (session.layout as LayoutDefinition | undefined) ?? value.layout;
  if (!layout || layout.photoCount !== session.photoCount) {
    try {
      const catalog = await loadCatalog();
      const matched = catalog.layouts.find(l => l.id === session.layoutId || l.photoCount === session.photoCount);
      if (matched) layout = matched;
    } catch {
      // keep fallback
    }
  }

  const storedPhotos = value.photos ?? [], storedById = new Map(storedPhotos.map(photo => [photo.fileId ?? photo.id, photo]));
  const originals = session.files.filter(file => file.type === 'original').sort((a, b) => a.fileIndex - b.fileIndex);
  const restored = await Promise.all(originals.map(async file => {
    try {
      return {
        id: file.id,
        index: file.fileIndex,
        fileId: file.id,
        // Fetched with the session header and shown as a blob; the token must
        // never end up in a URL that gets logged or shared.
        localUrl: await api.sessionFileBlobUrl(session, file.id),
        width: storedById.get(file.id)?.width ?? 1920,
        height: storedById.get(file.id)?.height ?? 1080
      } as CapturedPhoto;
    } catch {
      // The file is no longer on disk. Leaving it out lets the guest re-shoot the
      // gap instead of staring at a broken thumbnail.
      return null;
    }
  }));
  const photos = restored.filter((photo): photo is CapturedPhoto => photo !== null);

  const state: BoothState = session.status === 'completed'
    ? 'RESULT'
    : value.state === 'EDIT' || value.state === 'EDITING' || value.state === 'COMPOSING'
      ? 'EDIT'
      : photos.length >= session.photoCount
        ? 'REVIEW'
        : 'SHOOTING';

  if (isCurrent()) hydrate(session, layout, photos, state, value.retakenIndices ?? [], value.stickers);
};

export function BoothPage() {
  const state = useBoothStore(s => s.state), error = useBoothStore(s => s.error), setError = useBoothStore(s => s.setError), configure = useBoothStore(s => s.configure), hydrate = useBoothStore(s => s.hydrate);
  const reviewPhotos = useBoothStore(s => (s.state === 'REVIEW' || s.state === 'PHOTO_REVIEW') ? s.photos : EMPTY_PHOTOS);
  const session = useBoothStore(s => s.session);
  const busy = useBoothStore(s => s.busy);
  const [invalidSessionId, setInvalidSessionId] = useState<string | null>(null);
  useEffect(() => { restoreDisplayLink(); }, []);
  useEffect(() => { setDisplayScreen(displayScreenFor(state)); }, [state]);
  useEffect(() => { setReviewSlideshow(reviewPhotos.map(photo => photo.localUrl)); }, [reviewPhotos]);
  useEffect(() => {
    const isResult = state === 'RESULT' || state === 'DOWNLOAD' || state === 'COMPLETED';
    const token = session?.publicToken ?? '';
    const photos = session?.files.filter(file => file.type === 'original').sort((a, b) => a.fileIndex - b.fileIndex) ?? [];
    setResultQr(isResult && token ? buildShareUrl(session?.publicUrl, token, window.location.origin) : null);
    setResultPhotos(isResult && token ? photos.slice(0, 4).map(file => api.publicFileUrl(token, file.id)) : []);
  }, [state, session?.publicToken, session?.publicUrl, session?.files]);
  useEffect(() => {
    let active = true;
    let restoreVersion = 0;
    void api.getConfig().then(value => { if (active) configure(value); }).catch(cause => { if (active) setError(cause.message); });

    const restore = (value: ActiveSession) => {
      if (!value?.session?.id || !value.layout) return;
      const version = ++restoreVersion;
      const initialSession = useBoothStore.getState().session;
      const isCurrent = () => active && version === restoreVersion && useBoothStore.getState().session === initialSession && !useBoothStore.getState().busy;
      void restoreActive(value, hydrate, isCurrent).catch(cause => {
        if (!isCurrent()) return;
        if (api.isSessionAccessError(cause)) {
          // The saved session is no longer usable. Return to Start instead of
          // repeatedly restoring credentials the server has already rejected.
          if (!initialSession) {
            useBoothStore.getState().reset();
            setError('????????????????? ????????????????????????????????');
          } else if (initialSession.id === value.session.id) {
            setInvalidSessionId(initialSession.id);
          }
          return;
        }
        setError(cause instanceof Error ? cause.message : String(cause));
      });
    };

    try {
      const stored = localStorage.getItem('pb:active-session');
      if (stored && !useBoothStore.getState().session) restore(JSON.parse(stored) as ActiveSession);
    } catch {
      try { localStorage.removeItem('pb:active-session'); } catch { /* Storage unavailable. */ }
    }
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.data?.type !== 'photo-booth:session') return;
      restore(event.data.payload as ActiveSession);
    };
    const onAccessError = (event: Event) => {
      const { id, token } = (event as CustomEvent<{ id: string; token: string | null }>).detail;
      const current = useBoothStore.getState().session;
      if (current?.id === id && (current.sessionToken ?? current.publicToken) === token) {
        setInvalidSessionId(id);
      }
    };
    window.addEventListener('message', onMessage);
    window.addEventListener('photo-booth:session-access-error', onAccessError);
    api.heartbeat('unknown', 'offline');
    return () => {
      active = false;
      window.removeEventListener('message', onMessage);
      window.removeEventListener('photo-booth:session-access-error', onAccessError);
      api.heartbeat('unknown', 'offline');
    };
  }, [configure, hydrate, setError]);

  // There is no separate setup screen: Start opens the camera, and the layout and
  // countdown are chosen from the camera's side panel. The legacy SETUP and
  // *_SELECTION states map onto the camera too, so a session that was saved before
  // this change still resumes somewhere the guest can keep shooting.
  const screen = state === 'HOME' || state === 'IDLE' ? <KioskHome />
    : state === 'SHOOTING' || ['SETUP', 'CAMERA_READY', 'COUNTDOWN', 'CAPTURING', 'PROCESSING', 'LAYOUT_SELECTION', 'LIGHT_SELECTION', 'COUNTDOWN_SELECTION'].includes(state) ? <CameraReady />
      : state === 'REVIEW' || state === 'PHOTO_REVIEW' ? <Review />
        : state === 'EDIT' || state === 'EDITING' || state === 'COMPOSING' ? <CanvasEditor />
          : state === 'RESULT' || state === 'DOWNLOAD' ? <DownloadScreen />
            : null;

  const screenKey = ['SHOOTING', 'CAMERA_READY', 'COUNTDOWN', 'CAPTURING', 'PROCESSING', 'SETUP', 'LAYOUT_SELECTION', 'LIGHT_SELECTION', 'COUNTDOWN_SELECTION'].includes(state) ? 'CAMERA'
    : ['EDIT', 'EDITING', 'COMPOSING'].includes(state) ? 'EDIT'
      : ['REVIEW', 'PHOTO_REVIEW'].includes(state) ? 'REVIEW'
        : ['RESULT', 'DOWNLOAD'].includes(state) ? 'RESULT'
          : state;

  return (
    <div className="booth-root">
      <div className="booth-screen" key={screenKey}>{screen}</div>
      <DisplayPairButton />
      <Toast message={error} onClose={() => setError(null)} />
      {session && invalidSessionId === session.id && (
        <div className="pb-dialog-overlay" role="dialog" aria-modal="true" aria-labelledby="invalid-session-title">
          <div className="pb-dialog-card">
            <h2 className="pb-dialog__title" id="invalid-session-title">?????????????????????????????</h2>
            <p className="pb-dialog__desc">?????????????????????????????????????????????? ????????????????????????????????????????????????????????????</p>
            <div className="pb-dialog__actions">
              <Btn disabled={busy} onClick={() => {
                useBoothStore.getState().reset();
                setInvalidSessionId(null);
              }}>????????????????</Btn>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function KioskHome() {
  const config = useBoothStore(s => s.config), start = useBoothStore(s => s.start), busy = useBoothStore(s => s.busy);
  const logos = useMemo(() => brandingLogoUrls(config?.branding), [config?.branding]);
  const brandText = useMemo(() => brandingText(config?.branding), [config?.branding]);
  const begin = async () => {
    if (busy) return;
    const catalog = await loadCatalog();
    const layout = catalog.layouts.find(item => item.id === config?.defaultLayout) ?? catalog.layouts[0];
    if (layout) await start(layout);
  };

  const onSurfaceActivate = (event: React.MouseEvent<HTMLElement> | React.KeyboardEvent<HTMLElement>) => {
    if (busy) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('a, button, input, select, textarea, [role="button"], [data-no-start]')) return;
    if ('key' in event) {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
    }
    void begin();
  };

  // The attract screen carries no product furniture — it is the reference
  // composition: near-black room, film light leak, wordmark, one arrow.
  return (
    <main
      className="pb-page pb-attract"
      aria-label="หน้าเริ่มต้นตู้ถ่ายภาพ — แตะที่ใดก็ได้เพื่อเริ่มถ่ายภาพ"
      onClick={onSurfaceActivate}
      onKeyDown={onSurfaceActivate}
      tabIndex={0}
      aria-busy={busy}
    >
      {/* film light leak, drawn from gradients; grain sits above everything */}
      <span className="pb-attract__leak" aria-hidden="true" />
      <span className="pb-attract__grain" aria-hidden="true" />

      {(logos.length > 0 || brandText) && (
        <div className="pb-attract__brand" aria-hidden="true">
          {logos.map((logo, index) => (
            <img
              key={`${index}-${logo.slice(0, 48)}`}
              className="pb-attract__logo"
              src={logo}
              alt=""
              draggable={false}
            />
          ))}
          {brandText ? <span className="pb-attract__text">{brandText}</span> : null}
        </div>
      )}

      <h1 className="pb-attract__word">PHOTO<br />BOOTH</h1>

      {/* Spec §6: the CTA is a real button with an accessible name and a wide
          transparent hit area; the rest of the screen also starts the booth. */}
      <button
        type="button"
        className="pb-attract__hint"
        aria-label={busy ? 'กำลังเปิดกล้อง' : 'กดที่หน้าจอเพื่อเริ่ม'}
        aria-busy={busy}
        disabled={busy}
        onClick={(event) => {
          event.stopPropagation();
          if (!busy) void begin();
        }}
      >
        <span className="pb-attract__hint-text" aria-hidden="true">
          {busy ? 'กำลังเปิดกล้อง…' : 'กดที่หน้าจอเพื่อเริ่ม'}
        </span>
        <svg className="pb-attract__arrow" viewBox="0 0 220 20" width="220" height="20" fill="none" aria-hidden="true">
          <line x1="8" y1="10" x2="196" y2="10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          <path d="M188 4 L204 10 L188 16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
    </main>
  );
}
