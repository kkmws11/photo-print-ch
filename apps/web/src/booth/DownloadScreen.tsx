import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import * as api from '../api';
import { QR } from '../components/QR';
import { useBoothStore } from './store';
import { buildShareUrl } from './shareUrl';
import type { SessionDto } from '@photo-booth/shared';
import { BoothHeader, Btn, Loader, StatusChip } from './ui';
import { BoothImageZoom } from './BoothImageZoom';

const RETURN_TIMEOUT_SECONDS = 90;

const formatRemaining = (ms: number) => {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours > 0) return `${hours} ชม. ${minutes} นาที`;
  if (minutes > 0) return `${minutes} นาที ${seconds} วินาที`;
  return `${seconds} วินาที`;
};

const THAI_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

const formatExpiry = (timestamp: number) => {
  const d = new Date(timestamp);
  const day = d.getDate();
  const month = THAI_MONTHS[d.getMonth()] ?? '';
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${day} ${month} ${hours}:${minutes}`;
};

export function DownloadScreen() {
  const initial = useBoothStore(s => s.session);
  const config = useBoothStore(s => s.config);
  const reset = useBoothStore(s => s.reset);
  const [session, setSession] = useState<SessionDto | null>(initial);
  const [loading, setLoading] = useState<boolean>(!initial || !initial.files.some(f => f.type === 'final'));
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [videoBlobUrl, setVideoBlobUrl] = useState<string | null>(null);
  const [showStill, setShowStill] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [countdown, setCountdown] = useState<number>(RETURN_TIMEOUT_SECONDS);
  const [now, setNow] = useState<number>(() => Date.now());
  const [zoomed, setZoomed] = useState(false);
  const pollTimerRef = useRef<number | null>(null);
  const returnTimerRef = useRef<number | null>(null);

  const videoFile = session?.files.find(item => item.type === 'video');
  const videoFileId = videoFile?.id;
  const publicToken = session?.publicToken ?? '';

  // The timelapse clip is streamed inline from the public share URL; only fall
  // back to an authenticated blob when the session has no public token.
  useEffect(() => {
    setShowStill(false);
    setVideoFailed(false);
    setVideoBlobUrl(null);
    if (!session || !videoFileId || publicToken) return;
    let cancelled = false;
    void api.sessionFileBlobUrl(session, videoFileId)
      .then(url => { if (!cancelled) setVideoBlobUrl(url); })
      .catch(() => undefined);
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.id, videoFileId, publicToken]);

  // The store can hand us a different session snapshot once the editor finishes
  // composing. `useState(initial)` only ever looked at the first render, so the
  // screen kept showing stale session data. A newer polled snapshot wins.
  useEffect(() => {
    if (!initial) return;
    setSession(previous => (previous?.updatedAt === initial.updatedAt ? previous : initial));
  }, [initial]);

  // Poll for the session if not loaded or if final image is still being prepared
  useEffect(() => {
    let attempts = 0;
    const maxAttempts = 30;

    const checkSession = async () => {
      if (!initial?.id) return;
      try {
        const token = initial.sessionToken ?? initial.publicToken;
        const latest = await api.getSession(initial.id, token);
        setSession(latest);

        const hasFinal = latest.files.some(f => f.type === 'final');
        if (hasFinal || latest.status === 'completed') {
          setLoading(false);
          if (pollTimerRef.current) {
            clearInterval(pollTimerRef.current);
            pollTimerRef.current = null;
          }
          // Fetch blob url if possible
          const target = latest.files.find(f => f.type === 'final')
            ?? (latest.status === 'completed' ? latest.files.find(f => f.type === 'preview') : undefined);
          if (target) {
            void api.sessionFileBlobUrl(latest, target.id).then(setBlobUrl).catch(() => undefined);
          }
          return;
        }
      } catch {
        // Continue polling
      }

      attempts++;
      if (attempts >= maxAttempts) {
        setLoading(false);
        if (pollTimerRef.current) {
          clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
        }
      }
    };

    // If initial already has final, grab blobUrl immediately
    if (initial?.files?.some(f => f.type === 'final')) {
      const target = initial.files.find(f => f.type === 'final');
      if (target) {
        void api.sessionFileBlobUrl(initial, target.id).then(setBlobUrl).catch(() => undefined);
      }
      setLoading(false);
    } else if (initial?.status === 'completed' && initial.files.some(f => f.type === 'preview')) {
      const target = initial.files.find(f => f.type === 'preview');
      if (target) void api.sessionFileBlobUrl(initial, target.id).then(setBlobUrl).catch(() => undefined);
      setLoading(false);
    } else if (initial?.id) {
      void checkSession();
      pollTimerRef.current = window.setInterval(() => {
        void checkSession();
      }, 1500);
    } else {
      setLoading(false);
    }

    return () => {
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
      }
    };
  }, [initial]);

  // Clean up blob URL on unmount
  useEffect(() => {
    return () => {
      if (blobUrl?.startsWith('blob:')) {
        URL.revokeObjectURL(blobUrl);
      }
    };
  }, [blobUrl]);

  // Restart 90-second auto return to home for next guest on user interaction
  const startTimer = useCallback(() => {
    if (returnTimerRef.current) {
      clearInterval(returnTimerRef.current);
    }
    setCountdown(RETURN_TIMEOUT_SECONDS);
    returnTimerRef.current = window.setInterval(() => {
      setCountdown(prev => {
        if (prev <= 1) {
          if (returnTimerRef.current) {
            clearInterval(returnTimerRef.current);
            returnTimerRef.current = null;
          }
          reset();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }, [reset]);

  useEffect(() => {
    startTimer();

    const onUserActivity = () => {
      startTimer();
    };

    window.addEventListener('pointerdown', onUserActivity, { passive: true });
    window.addEventListener('touchstart', onUserActivity, { passive: true });
    window.addEventListener('keydown', onUserActivity, { passive: true });

    return () => {
      if (returnTimerRef.current) {
        clearInterval(returnTimerRef.current);
        returnTimerRef.current = null;
      }
      window.removeEventListener('pointerdown', onUserActivity);
      window.removeEventListener('touchstart', onUserActivity);
      window.removeEventListener('keydown', onUserActivity);
    };
  }, [startTimer]);

  // A real clock for the link lifetime, so the countdown in the QR card is the
  // server's retention window rather than a decorative timer.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const handleNextGuest = () => {
    reset();
  };

  const finalFile = session?.files.find(item => item.type === 'final')
    ?? (session?.status === 'completed' ? session.files.find(item => item.type === 'preview') : undefined);

  const completedAt = session?.completedAt ?? session?.updatedAt ?? session?.createdAt;
  const retentionHours = config?.retentionHours ?? 24;
  const expiresAt = completedAt ? new Date(completedAt).getTime() + retentionHours * 3_600_000 : null;
  const remaining = expiresAt !== null ? Math.max(0, expiresAt - now) : null;
  const expired = remaining !== null && remaining <= 0;

  // State: No session found
  if (!session && !loading) {
    return (
      <main className="pb-page pb-result" aria-label="รับภาพถ่าย">
        <BoothHeader
          eyebrow="ขั้นตอนสุดท้าย"
          title="รับภาพถ่าย"
          subtitle="ภาพถ่ายของคุณจะแสดงที่นี่"
          step={4}
          status={<StatusChip tone="bad">ไม่พบภาพ</StatusChip>}
        />
        <div className="pb-state-card">
          <span className="pb-state-card__kicker">PHOTO BOOTH</span>
          <h2>ไม่พบภาพถ่ายในรอบนี้</h2>
          <p>คุณสามารถเริ่มถ่ายภาพรอบใหม่ได้ทันที</p>
          <Btn variant="primary" onClick={handleNextGuest}>เริ่มถ่ายภาพรอบใหม่</Btn>
        </div>
      </main>
    );
  }

  // State: Loading / generating final photo
  if (loading && !finalFile) {
    return (
      <main className="pb-page pb-result" aria-label="รับภาพ">
        <BoothHeader
          title="รับภาพ"
          step={4}
        />
        <div className="pb-state-card">
          <span className="pb-state-card__kicker">PHOTO BOOTH</span>
          <h2>กำลังเตรียมภาพถ่าย</h2>
          <Loader label="กำลังประมวลผลภาพถ่ายความละเอียดสูง กรุณารอสักครู่…" />
          <Btn variant="secondary" onClick={handleNextGuest}>กลับหน้าเริ่มต้น</Btn>
        </div>
      </main>
    );
  }

  // State: session exists but no final and polling is finished
  if (!finalFile && !loading) {
    return (
      <main className="pb-page pb-result" aria-label="รับภาพ">
        <BoothHeader
          title="รับภาพ"
          step={4}
        />
        <div className="pb-state-card">
          <span className="pb-state-card__kicker">PHOTO BOOTH</span>
          <h2>ยังไม่พบภาพสุดท้าย</h2>
          <p>ระบบใช้เวลานานกว่าปกติในการสร้างภาพ กรุณาลองโหลดอีกครั้งหรือเริ่มถ่ายใหม่</p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
            <Btn variant="secondary" onClick={() => window.location.reload()}>โหลดอีกครั้ง</Btn>
            <Btn variant="primary" onClick={handleNextGuest}>เริ่มถ่ายภาพใหม่</Btn>
          </div>
        </div>
      </main>
    );
  }

  // Final photo and share link
  const photoUrl = finalFile && publicToken
    ? api.publicFileUrl(publicToken, finalFile.id)
    : blobUrl ?? '';
  // Timelapse clip recorded while the guest was shooting; fall back to the
  // still image when a session has no clip (or the browser cannot play it).
  const videoUrl = videoFileId
    ? (publicToken ? api.publicFileUrl(publicToken, videoFileId) : videoBlobUrl)
    : null;
  const canShowVideo = Boolean(videoUrl && !videoFailed);
  const showingVideo = canShowVideo && !showStill;
  const layout = session?.layout;
  const previewRatioStyle = layout && layout.width > 0 && layout.height > 0
    ? ({ '--pb-preview-ratio': `${layout.width} / ${layout.height}` } as CSSProperties)
    : undefined;
  // The QR must point at the address the guest actually opened (LAN IP, domain,
  // ...), not at whatever host the API saw. Behind a dev proxy the API can report
  // 127.0.0.1, which is useless once a phone scans the code.
  const shareUrl = buildShareUrl(session?.publicUrl, publicToken, window.location.origin);
  const qrReady = Boolean(shareUrl && finalFile && !expired);

  return (
    <main className="pb-page pb-result" aria-label="รับภาพ" style={previewRatioStyle}>
      <div className="pb-result__aurora" aria-hidden="true" />

      <BoothHeader
        title="รับภาพ"
        step={4}
      />

      <div className="pb-result__body">
        {/* Column 1: Left - Timelapse video (with a toggle to the still photo) */}
        <section
          className={`pb-result__photo${canShowVideo ? ' pb-result__photo--with-toggle' : ''}`}
          aria-label="ภาพถ่ายของคุณ"
        >
          <figure
            className={`pb-result__photo-frame${showingVideo ? ' pb-result__photo-frame--video' : ''}`}
            onClick={showingVideo ? undefined : () => photoUrl && setZoomed(true)}
            role={showingVideo ? undefined : 'button'}
            tabIndex={showingVideo ? undefined : 0}
            onKeyDown={showingVideo ? undefined : (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                if (photoUrl) setZoomed(true);
              }
            }}
            aria-label={showingVideo ? 'วิดีโอ Timelapse จากตู้ถ่ายภาพ' : 'แตะเพื่อดูภาพขนาดใหญ่'}
          >
            {showingVideo ? (
              <video
                key={videoUrl}
                src={videoUrl ?? undefined}
                poster={photoUrl || undefined}
                autoPlay
                loop
                muted
                playsInline
                preload="auto"
                onError={() => setVideoFailed(true)}
                aria-label="วิดีโอ Timelapse จากตู้ถ่ายภาพ"
              />
            ) : photoUrl ? (
              <img src={photoUrl} alt="ภาพถ่ายของคุณ" />
            ) : (
              <Loader label="กำลังโหลดภาพ…" />
            )}
          </figure>
          {canShowVideo && (
            <button
              type="button"
              className="pb-result__media-toggle"
              onClick={() => setShowStill(prev => !prev)}
            >
              {showStill ? (
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="2.5" y="5" width="13" height="14" rx="2.5" />
                  <path d="m15.5 10 6-3.5v11l-6-3.5" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="3" y="5" width="18" height="14" rx="2.5" />
                  <circle cx="8.5" cy="10" r="1.5" />
                  <path d="m21 16-5-5-8 8" />
                </svg>
              )}
              <span>{showStill ? 'แสดงวิดีโอ Timelapse' : 'แสดงภาพนิ่ง'}</span>
            </button>
          )}
        </section>

        {/* Column 2: Center - QR Code Card */}
        <aside className="pb-qr-card" aria-label="สแกน QR เพื่อรับภาพ">
          <h2>สแกนเพื่อรับภาพของคุณ</h2>

          {expired ? (
            <div className="pb-qr-box pb-qr-box--error">
              ลิงก์นี้หมดอายุแล้ว กรุณาสร้างผลงานรอบใหม่
            </div>
          ) : qrReady ? (
            <div className="pb-qr-box">
              <QR value={shareUrl} size={232} />
            </div>
          ) : (
            <div className="pb-qr-box pb-qr-box--error">
              ยังไม่สามารถสร้าง QR Code ได้ กรุณาลองโหลดหน้าใหม่
            </div>
          )}

          <div className="pb-qr-steps">
            <span><i>1</i> เปิดกล้องมือถือ</span>
            <span><i>2</i> สแกนรหัส</span>
            <span><i>3</i> บันทึกภาพ</span>
          </div>

          <div className="pb-qr-card__meta">
            <div className="pb-info-row">
              <span className="pb-info-label">สถานะลิงก์</span>
              <span className="pb-info-value">{expired ? 'หมดอายุแล้ว' : remaining !== null ? `เหลือ ${formatRemaining(remaining)}` : 'พร้อมใช้งาน'}</span>
            </div>
            <div className="pb-info-row">
              <span className="pb-info-label">หมดอายุ</span>
              <span className="pb-info-value">{expiresAt !== null ? formatExpiry(expiresAt) : '—'}</span>
            </div>
          </div>
        </aside>

        {/* Column 3: Right - Start Next Session CTA Pill */}
        <section className="pb-result__action-area" aria-label="ดำเนินการต่อ">
          <button
            type="button"
            className="pb-result__cta"
            onClick={handleNextGuest}
            aria-label="กดที่นี่เพื่อเริ่มถ่ายต่อไป"
          >
            <span className="pb-result__cta-text">กดที่นี่เพื่อเริ่มถ่ายต่อไป</span>
            <svg
              className="pb-result__cta-arrow"
              viewBox="0 0 280 20"
              width="280"
              height="20"
              fill="none"
              aria-hidden="true"
            >
              <line x1="2" y1="10" x2="260" y2="10" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
              <path d="M254 3 L276 10 L254 17 Z" fill="currentColor" />
            </svg>
          </button>
          <div className="pb-result__countdown-notice">
            กลับสู่หน้าหลักอัตโนมัติใน <b>{countdown}</b> วินาที
          </div>
        </section>
      </div>

      {zoomed && photoUrl && (
        <BoothImageZoom
          src={photoUrl}
          alt="ภาพถ่ายขนาดใหญ่"
          title="ภาพถ่ายของคุณ"
          onClose={() => setZoomed(false)}
        />
      )}
    </main>
  );
}
