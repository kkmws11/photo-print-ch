import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { brandingLogoUrls, brandingText, type BoothBranding, type PrintJobDto, type PublicSessionDto } from '@photo-booth/shared';
import { Button, Loader } from '../components/Primitives';

import { PrintModal } from '../components/PrintModal';
import * as api from '../api';

type SavePlatform = 'ios' | 'android' | 'other';

interface SaveTarget {
  url: string;
  title: string;
  filename: string;
  mimeType: string;
}

const SAVE_TIPS: Record<SavePlatform, string> = {
  ios: 'แตะค้างที่รูป → เลือก “บันทึกรูปภาพ”',
  android: 'แตะค้างที่รูป → “ดาวน์โหลดรูปภาพ” (หรือกด 1–4)',
  other: 'คลิกขวาที่รูป → “บันทึกรูปภาพ”'
};

const getSavePlatform = (): SavePlatform => {
  const userAgent = navigator.userAgent;
  if (/iPad|iPhone|iPod/i.test(userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
    return 'ios';
  }
  if (/Android/i.test(userAgent)) return 'android';
  return 'other';
};

const extensionForMime = (mimeType: string): string => {
  const base = (mimeType || '').split(';')[0]?.trim().toLowerCase() ?? '';
  if (base === 'image/png') return 'png';
  if (base === 'image/webp') return 'webp';
  if (base === 'image/heic' || base === 'image/heif') return 'heic';
  if (base === 'image/gif') return 'gif';
  if (base === 'video/webm') return 'webm';
  if (base === 'video/mp4') return 'mp4';
  if (base.startsWith('video/')) return base.includes('mp4') ? 'mp4' : 'webm';
  return 'jpg';
};
const isVideoTarget = (target: SaveTarget): boolean => target.mimeType.startsWith('video/');

const CameraMark = ({ size = 18 }: { size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 8.5h2.2l1.3-2h8.9l1.4 2H20a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9.5a1 1 0 0 1 1-1Z" />
    <circle cx="12" cy="13.4" r="3.4" />
  </svg>
);

const PrinterMark = ({ size = 20 }: { size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 9V2h12v7" />
    <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
    <rect x="6" y="14" width="12" height="8" rx="1" />
  </svg>
);

const ClockMark = () => (
  <svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 1.8" />
  </svg>
);

const AlertMark = () => (
  <svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3 2.5 20h19L12 3Z" />
    <path d="M12 10v4.5" />
    <path d="M12 17.5h.01" />
  </svg>
);

function Brand({ branding }: { branding?: BoothBranding | null }) {
  const logos = brandingLogoUrls(branding);
  const brandText = brandingText(branding);

  if (logos.length > 0) {
    return (
      <div
        className={`share-v2-brand share-v2-brand--logos${logos.length > 1 ? ' share-v2-brand--multi' : ''}`}
        aria-label="โลโก้ของตู้ถ่ายภาพ"
      >
        {logos.map((logo, index) => (
          <img
            key={`${index}-${logo.slice(0, 48)}`}
            className="share-v2-brand__logo"
            src={logo}
            alt={logos.length > 1 ? `โลโก้ของตู้ถ่ายภาพ ${index + 1}` : 'โลโก้ของตู้ถ่ายภาพ'}
            draggable={false}
          />
        ))}
        {brandText ? <span className="share-v2-brand__tag">{brandText}</span> : null}
      </div>
    );
  }

  if (brandText) {
    return (
      <div className="share-v2-brand" aria-label={brandText}>
        <span className="share-v2-brand__tag">{brandText}</span>
      </div>
    );
  }

  return (
    <div className="share-v2-brand">
      <span className="share-v2-mark" aria-hidden="true"><CameraMark size={17} /></span>
      <span className="share-v2-brand-text">PHOTO BOOTH</span>
    </div>
  );
}

export function PublicShare() {
  const { token = '' } = useParams();
  const [session, setSession] = useState<PublicSessionDto | null>(null);
  const [branding, setBranding] = useState<BoothBranding | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<'final' | 'originals' | 'gif' | 'video'>('final');
  const [lightboxImage, setLightboxImage] = useState<SaveTarget | null>(null);
  const [downloading, setDownloading] = useState<boolean>(false);
  const [downloadProgress, setDownloadProgress] = useState<string | null>(null);
  const [shareSuccess, setShareSuccess] = useState<boolean>(false);
  const [expired, setExpired] = useState<boolean>(false);
  const [showPrintModal, setShowPrintModal] = useState<boolean>(false);
  const [printJob, setPrintJob] = useState<PrintJobDto | null>(null);
  const [printEnabled, setPrintEnabled] = useState<boolean>(false);
  const [emailEnabled, setEmailEnabled] = useState<boolean>(false);
  const [emailRecipientConfigured, setEmailRecipientConfigured] = useState<boolean>(false);
  const [email, setEmail] = useState<string>('');
  const [emailSending, setEmailSending] = useState<boolean>(false);
  const [emailMessage, setEmailMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const timerRef = useRef<number | null>(null);
  const completedPollsRef = useRef<number>(0);

  useEffect(() => {
    void api.getConfig().then(cfg => {
      if (cfg?.branding) setBranding(cfg.branding);
      setEmailEnabled(cfg?.emailEnabled === true);
      setEmailRecipientConfigured(cfg?.emailRecipientConfigured === true);
    }).catch(() => {});
  }, []);

  // Some older mobile browsers do not support :has(). Unlock the document
  // explicitly so the guest can always scroll to the save button.
  useEffect(() => {
    const root = document.getElementById('root');
    document.documentElement.classList.add('public-share-page');
    document.body.classList.add('public-share-page');
    root?.classList.add('public-share-page');

    return () => {
      document.documentElement.classList.remove('public-share-page');
      document.body.classList.remove('public-share-page');
      root?.classList.remove('public-share-page');
    };
  }, []);

  const stopPolling = () => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const fetchSession = async () => {
    try {
      setError(null);
      const data = await api.getPublicSession(token);
      setSession(data);
      if (data.branding) setBranding(data.branding);
      setLoading(false);
      setExpired(false);

      const hasFinal = data.files.some(f => f.type === 'final');
      const hasVideo = data.files.some(f => f.type === 'video');
      const hasGif = data.files.some(f => f.type === 'gif');
      const isCompleted = data.status === 'completed';

      // Check print job status
      void api.getPrintStatus(token).then(pData => {
        if (pData.printJob) setPrintJob(pData.printJob);
        if (pData.printEnabled !== undefined) {
          setPrintEnabled(pData.printEnabled);
          if (!pData.printEnabled) {
            setShowPrintModal(false);
          }
        }
      }).catch(() => undefined);

      // Keep polling until completed and we have received both video and slideshow (if any),
      // or at least 6 polling attempts have elapsed after completion so we don't poll forever.
      if (isCompleted) {
        completedPollsRef.current += 1;
        // Stop only when the video and slideshow are both here — giving up
        // after a handful of polls used to hide files that were still encoding.
        if ((hasVideo && hasGif) || completedPollsRef.current >= 40) {
          stopPolling();
        }
      }
    } catch (cause) {
      setLoading(false);
      setError(cause instanceof Error ? cause.message : 'ไม่สามารถโหลดภาพถ่ายได้ กรุณาลองใหม่อีกครั้ง');
      // A share link that no longer resolves will never resolve: the session was
      // deleted, revoked, or aged out under the retention policy.
      if (cause instanceof Error && /SHARE_NOT_FOUND|not exist|ไม่พบ/.test(cause.message)) {
        stopPolling();
        setExpired(true);
      }
    }
  };

  useEffect(() => {
    let cancelled = false;
    let attempts = 0;
    let delay = 2_500;
    // A QR code is often opened well before the booth is finished. Polling
    // forever at a fixed 2.5s drained the guest's battery for a page that may
    // never receive a photo, so the interval backs off and then gives up.
    const MAX_ATTEMPTS = 60;

    const schedule = () => {
      if (cancelled) return;
      if (attempts >= MAX_ATTEMPTS) {
        setExpired(true);
        return;
      }
      timerRef.current = window.setTimeout(async () => {
        await fetchSession();
        attempts += 1;
        delay = Math.min(10_000, Math.round(delay * 1.4));
        schedule();
      }, delay);
    };

    void fetchSession();
    schedule();

    return () => {
      cancelled = true;
      stopPolling();
    };
  }, [token]);

  // Handle native Web Share API for sharing the share link
  const handleShare = async (imageUrl?: string, title?: string) => {
    const shareTitle = title ?? 'ภาพถ่ายจาก Photo Booth';
    const shareText = 'ดูภาพถ่ายความทรงจำจาก Photo Booth';
    const url = window.location.href;

    if (navigator.share) {
      try {
        await navigator.share({
          title: shareTitle,
          text: shareText,
          url
        });
        setShareSuccess(true);
        setTimeout(() => setShareSuccess(false), 3000);
      } catch {
        // User cancelled or share failed
      }
    } else {
      // Fallback: copy link to clipboard
      try {
        await navigator.clipboard.writeText(url);
        setShareSuccess(true);
        setTimeout(() => setShareSuccess(false), 3000);
      } catch {
        // Ignore clipboard failure
      }
    }
  };

  const handleEmailSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (emailSending) return;
    setEmailSending(true);
    setEmailMessage(null);
    try {
      const result = await api.sendSessionEmail(token, email.trim() || undefined);
      setEmailMessage({ kind: 'ok', text: `ส่งลิงก์ไปที่ ${result.to} แล้ว ✓` });
    } catch (cause) {
      setEmailMessage({
        kind: 'error',
        text: cause instanceof Error ? cause.message : 'ส่งอีเมลไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
      });
    } finally {
      setEmailSending(false);
    }
  };

  const triggerBlobDownload = (blob: Blob, filename: string) => {
    const blobUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    setTimeout(() => {
      link.remove();
      URL.revokeObjectURL(blobUrl);
    }, 1500);
  };

  const handleSave = async (targets: SaveTarget | SaveTarget[]) => {
    if (downloading) return;
    const list = Array.isArray(targets) ? targets : [targets];
    if (!list.length) return;

    setDownloading(true);
    const isSingle = list.length === 1;
    const isVideo = isSingle && isVideoTarget(list[0]!);
    setDownloadProgress(
      isSingle
        ? (isVideo ? 'กำลังเตรียมวิดีโอ…' : 'กำลังเตรียมรูปภาพ…')
        : `กำลังเตรียมรูป ${list.length} ภาพ…`
    );

    try {
      // 1. Fetch files in parallel as Blobs & Files
      const filesWithBlobs = await Promise.all(
        list.map(async (target) => {
          const response = await fetch(target.url);
          if (!response.ok) throw new Error('ไม่สามารถโหลดไฟล์ได้');
          const blob = await response.blob();
          const mimeType = blob.type || target.mimeType || (isVideoTarget(target) ? 'video/mp4' : 'image/jpeg');
          const ext = extensionForMime(mimeType);
          const cleanFilename = target.filename.toLowerCase().endsWith(`.${ext}`)
            ? target.filename
            : `${target.filename.replace(/\.[^/.]+$/, '')}.${ext}`;
          const file = new File([blob], cleanFilename, { type: mimeType });
          return { blob, file, filename: cleanFilename, title: target.title };
        })
      );

      const files = filesWithBlobs.map(f => f.file);

      // 2. Check native Web Share (iOS Safari & Android)
      // When files are passed, iOS native share sheet lets guest tap "Save Image" or "Save 4 Images" straight into Apple Photos!
      const canShare = Boolean(
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files })
      );

      if (savePlatform === 'ios' && canShare) {
        try {
          await navigator.share({
            files,
            title: isSingle ? list[0]!.title : `รูปถ่ายจาก Photo Booth (${files.length} ภาพ)`
          });
          setDownloadProgress(isSingle ? 'บันทึกเรียบร้อยแล้ว ✓' : `บันทึกครบทั้ง ${files.length} ภาพแล้ว ✓`);
          return;
        } catch (cause) {
          if (cause instanceof DOMException && cause.name === 'AbortError') {
            setDownloading(false);
            setDownloadProgress(null);
            return;
          }
          // Fall back to direct blob download
        }
      }

      // 3. Direct blob download (for Android, Desktop, or iOS fallback)
      for (let i = 0; i < filesWithBlobs.length; i++) {
        const item = filesWithBlobs[i]!;
        triggerBlobDownload(item.blob, item.filename);
        if (i < filesWithBlobs.length - 1) {
          await new Promise(r => setTimeout(r, 200));
        }
      }
      setDownloadProgress(
        isSingle
          ? (isVideo ? 'ดาวน์โหลดวิดีโอแล้ว ✓' : 'ดาวน์โหลดรูปภาพแล้ว ✓')
          : `ดาวน์โหลดครบ ${files.length} ภาพแล้ว ✓`
      );
    } catch (cause) {
      // Direct URL fallback if fetch/blob failed
      for (const target of list) {
        const link = document.createElement('a');
        link.href = api.publicFileDownloadUrl(target.url);
        link.download = target.filename;
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        setTimeout(() => link.remove(), 1000);
      }
      setDownloadProgress('กำลังเริ่มดาวน์โหลด…');
    } finally {
      setTimeout(() => {
        setDownloading(false);
        setDownloadProgress(null);
      }, 2500);
    }
  };

  // Error State
  if (error) {
    return (
      <main className="share-v2-page share-v2-page--state">
        <div className="share-v2-leak" aria-hidden="true" />
        <div className="share-v2-grain" aria-hidden="true" />
        <div className="share-v2-topbar">
          <Brand branding={branding} />
        </div>
        <div className="share-v2-state">
          <span className="share-v2-state__icon" aria-hidden="true">{expired ? <ClockMark /> : <AlertMark />}</span>
          <h1>{expired ? 'ลิงก์หมดอายุแล้ว' : 'เปิดรูปไม่ได้'}</h1>
          <p>{expired ? 'สแกน QR ที่บูธอีกครั้ง' : error}</p>
          {!expired && (
            <Button onClick={() => void fetchSession()} className="share-v2-primary">
              ลองอีกครั้ง
            </Button>
          )}
        </div>
      </main>
    );
  }

  // Loading initial state
  if (loading && !session) {
    return (
      <main className="share-v2-page share-v2-page--state">
        <div className="share-v2-leak" aria-hidden="true" />
        <div className="share-v2-grain" aria-hidden="true" />
        <div className="share-v2-topbar">
          <Brand branding={branding} />
        </div>
        <div className="share-v2-state">
          <Loader label="กำลังค้นหารูปของคุณ…" />
          <h1>กำลังเปิดรูป…</h1>
        </div>
      </main>
    );
  }

  // Session not found
  if (!session) {
    return (
      <main className="share-v2-page share-v2-page--state">
        <div className="share-v2-leak" aria-hidden="true" />
        <div className="share-v2-grain" aria-hidden="true" />
        <div className="share-v2-topbar">
          <Brand branding={branding} />
        </div>
        <div className="share-v2-state">
          <span className="share-v2-state__icon" aria-hidden="true"><CameraMark size={34} /></span>
          <h1>ไม่พบรูป</h1>
          <p>ลิงก์อาจหมดอายุ สแกน QR ที่บูธอีกครั้ง</p>
        </div>
      </main>
    );
  }

  const finalFile = session.files.find(file => file.type === 'final')
    ?? (session.status === 'completed' ? session.files.find(file => file.type === 'preview') : undefined);
  const gifFile = session.files.find(file => file.type === 'gif');
  const videoFile = session.files.find(file => file.type === 'video');
  const originalFiles = session.files
    .filter(file => file.type === 'original')
    .sort((a, b) => a.fileIndex - b.fileIndex);

  const savePlatform = getSavePlatform();
  const finalSaveTarget: SaveTarget | null = finalFile
    ? {
        url: api.publicFileUrl(token, finalFile.id),
        title: 'ภาพโฟโต้สตริป',
        filename: `PhotoBooth-${session.id}.${extensionForMime(finalFile.mimeType)}`,
        mimeType: finalFile.mimeType
      }
    : null;
  const originalSaveTargets: SaveTarget[] = originalFiles.map((file, idx) => ({
    url: api.publicFileUrl(token, file.id),
    title: `ภาพที่ ${idx + 1}`,
    filename: `PhotoBooth-${session.id}-${idx + 1}.${extensionForMime(file.mimeType)}`,
    mimeType: file.mimeType
  }));
  const isGifVideo = Boolean(gifFile && gifFile.mimeType.startsWith('video/'));
  const gifSaveTarget: SaveTarget | null = gifFile
    ? {
        url: api.publicFileUrl(token, gifFile.id),
        title: isGifVideo ? 'วิดีโอสไลด์โชว์' : 'GIF สไลด์โชว์',
        filename: `PhotoBooth-${session.id}.${extensionForMime(gifFile.mimeType)}`,
        mimeType: gifFile.mimeType
      }
    : null;
  const videoSaveTarget: SaveTarget | null = videoFile
    ? {
        url: api.publicFileUrl(token, videoFile.id),
        title: 'วิดีโอ',
        filename: `PhotoBooth-${session.id}.${extensionForMime(videoFile.mimeType)}`,
        mimeType: videoFile.mimeType
      }
    : null;
  const saveTargetsForCurrentTab = activeTab === 'final'
    ? (finalSaveTarget ? [finalSaveTarget] : [])
    : activeTab === 'originals'
      ? originalSaveTargets
      : activeTab === 'gif'
        ? (gifSaveTarget ? [gifSaveTarget] : [])
        : (videoSaveTarget ? [videoSaveTarget] : []);
  const saveButtonLabel = activeTab === 'final'
    ? 'บันทึกรูปภาพ'
    : activeTab === 'originals'
      ? `บันทึกรูปทั้ง ${originalSaveTargets.length} ภาพ`
      : activeTab === 'gif'
        ? (isGifVideo ? 'บันทึกวิดีโอสไลด์โชว์' : 'บันทึก GIF')
        : 'บันทึกวิดีโอ';
  const saveTip = activeTab === 'originals'
    ? (savePlatform === 'other'
      ? 'คลิกขวาที่แต่ละรูป → “บันทึกรูปภาพ” หรือกดปุ่มด้านล่างเพื่อดาวน์โหลดทั้งหมด'
      : 'แตะค้างที่รูปภาพ → “บันทึกรูปภาพ” หรือกดปุ่มด้านล่างเพื่อดาวน์โหลดทั้งหมด')
    : saveTargetsForCurrentTab[0] && isVideoTarget(saveTargetsForCurrentTab[0])
      ? (savePlatform === 'ios' ? 'แตะปุ่มเพื่อบันทึกวิดีโอ (หรือแตะค้างที่วิดีโอเพื่อบันทึก)' : 'แตะปุ่มเพื่อดาวน์โหลดวิดีโอ')
      : SAVE_TIPS[savePlatform];

  return (
    <main className="share-v2-page">
      <div className="share-v2-leak" aria-hidden="true" />
      <div className="share-v2-grain" aria-hidden="true" />
      <div className="share-v2-topbar">
        <Brand branding={branding} />
      </div>
      <div className="share-v2-shell">
        <h1 className="share-v2-title">รูปของคุณ</h1>

        <nav className="share-v2-tabs" aria-label="เลือกรูปภาพ" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'final'}
            className={activeTab === 'final' ? 'active' : ''}
            onClick={() => setActiveTab('final')}
          >
            ภาพชุด
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'originals'}
            className={activeTab === 'originals' ? 'active' : ''}
            onClick={() => setActiveTab('originals')}
          >
            ภาพเดี่ยว{originalFiles.length > 0 ? ` (${originalFiles.length})` : ''}
          </button>
          {gifFile && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'gif'}
              className={activeTab === 'gif' ? 'active' : ''}
              onClick={() => setActiveTab('gif')}
            >
              {isGifVideo ? 'วิดีโอสไลด์' : 'GIF'}
            </button>
          )}
          {videoFile && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'video'}
              className={activeTab === 'video' ? 'active' : ''}
              onClick={() => setActiveTab('video')}
            >
              วิดีโอ
            </button>
          )}
        </nav>

        {activeTab === 'final' && (
            <section className="share-v2-photo-card" aria-label="ภาพชุด">
              {finalFile && finalSaveTarget ? (
                <button
                  type="button"
                  className="share-v2-final-wrap"
                  onClick={() => setLightboxImage(finalSaveTarget)}
                  aria-label="ขยายภาพชุด"
                >
                  <img src={finalSaveTarget.url} alt="ภาพชุดจากตู้ถ่ายรูป" loading="eager" />
                </button>
              ) : (
                <div className="share-v2-loading"><Loader label="กำลังเตรียมภาพ…" /></div>
              )}
            </section>
        )}

        {activeTab === 'video' && (
          <section className="share-v2-photo-card" aria-label="วิดีโอ">
            {videoFile && videoSaveTarget ? (
              <video
                className="share-v2-final-wrap share-v2-video"
                src={videoSaveTarget.url}
                controls
                autoPlay
                loop
                muted
                playsInline
                preload="auto"
                aria-label="วิดีโอจากตู้ถ่ายรูป"
              />
            ) : (
              <div className="share-v2-loading"><Loader label="กำลังเตรียมวิดีโอ…" /></div>
            )}
          </section>
        )}

        {activeTab === 'gif' && (
          <section className="share-v2-photo-card" aria-label={isGifVideo ? 'วิดีโอสไลด์โชว์' : 'GIF สไลด์โชว์'}>
            {gifFile && gifSaveTarget ? (
              isGifVideo ? (
                <video
                  className="share-v2-final-wrap share-v2-video"
                  src={gifSaveTarget.url}
                  controls
                  autoPlay
                  loop
                  muted
                  playsInline
                  preload="auto"
                  aria-label="วิดีโอสไลด์โชว์จากตู้ถ่ายรูป"
                />
              ) : (
                <button
                  type="button"
                  className="share-v2-final-wrap"
                  onClick={() => setLightboxImage(gifSaveTarget)}
                  aria-label="ขยาย GIF"
                >
                  <img src={gifSaveTarget.url} alt="GIF สไลด์โชว์จากตู้ถ่ายรูป" loading="eager" />
                </button>
              )
            ) : (
              <div className="share-v2-loading"><Loader label="กำลังเตรียมวิดีโอสไลด์…" /></div>
            )}
          </section>
        )}

        {activeTab === 'originals' && (
          <section className="share-v2-originals-wrap" aria-label="ภาพเดี่ยว">
            {originalFiles.length > 0 ? (
              <div className="share-v2-originals">
                {originalFiles.map((file, idx) => {
                  const saveTargetForPhoto = originalSaveTargets[idx]!;
                  return (
                    <button
                      key={file.id}
                      type="button"
                      className="share-v2-original"
                      onClick={() => setLightboxImage(saveTargetForPhoto)}
                      aria-label={`ขยาย ${saveTargetForPhoto.title}`}
                    >
                      <img src={saveTargetForPhoto.url} alt={saveTargetForPhoto.title} loading="lazy" />
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="share-v2-loading"><p>ยังไม่มีภาพเดี่ยว</p></div>
            )}
          </section>
        )}

        <div className="share-v2-actions">
          {saveTargetsForCurrentTab.length > 0 && (
            <button
              type="button"
              className="share-v2-primary"
              disabled={downloading}
              onClick={() => void handleSave(saveTargetsForCurrentTab)}
            >
              {downloadProgress ?? saveButtonLabel}
            </button>
          )}

          {printEnabled && (
            <button
              type="button"
              className={`share-v2-print-primary${
                printJob?.status === 'completed'
                  ? ' share-v2-print-primary--completed'
                  : printJob?.status === 'queued' || printJob?.status === 'printing'
                    ? ' share-v2-print-primary--queued'
                    : ''
              }`}
              onClick={() => setShowPrintModal(true)}
            >
              <PrinterMark size={20} />
              <span>
                {printJob?.status === 'completed'
                  ? 'พิมพ์เสร็จแล้ว (ดูบัตรคิว)'
                  : printJob?.status === 'queued' || printJob?.status === 'printing'
                    ? `กำลังรอพิมพ์ • คิว #${String(printJob.queueNumber).padStart(3, '0')}`
                    : 'ขอพิมพ์ภาพถ่าย'}
              </span>
            </button>
          )}

          <details className="share-v2-more">
            <summary>เพิ่มเติม</summary>
            <div className="share-v2-more__actions">
              <a
                className="share-v2-secondary"
                href={api.downloadAllUrl(token)}
                download
                title="ดาวน์โหลดภาพทั้งหมดเป็นไฟล์ ZIP"
              >
                โหลด ZIP
              </a>
              <button type="button" className="share-v2-secondary" onClick={() => void handleShare()}>
                {shareSuccess ? 'คัดลอกแล้ว ✓' : 'แชร์ลิงก์'}
              </button>
            </div>
          </details>

          {saveTip && <p className="share-v2-tip">{saveTip}</p>}
        </div>

        {emailEnabled && (
          <form className="share-v2-email" onSubmit={(event) => void handleEmailSubmit(event)}>
            <label className="share-v2-email__label" htmlFor="share-email-input">
              ส่งลิงก์รูปทางอีเมล <span>(ไม่บังคับ)</span>
            </label>
            <div className="share-v2-email__row">
              <input
                id="share-email-input"
                className="share-v2-email__input"
                type="email"
                inputMode="email"
                autoComplete="email"
                maxLength={254}
                placeholder={emailRecipientConfigured ? 'เว้นว่างเพื่อส่งไปยังอีเมลที่ตั้งไว้' : 'you@example.com'}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
              <button
                type="submit"
                className="share-v2-secondary share-v2-email__button"
                disabled={emailSending}
              >
                {emailSending ? 'กำลังส่ง…' : 'ส่งลิงก์'}
              </button>
            </div>
            {emailMessage && (
              <p className={`share-v2-email__message share-v2-email__message--${emailMessage.kind}`}>
                {emailMessage.text}
              </p>
            )}
          </form>
        )}
      </div>

      {/* Lightbox Modal */}
      {lightboxImage && (
        <div className="share-guest-lightbox" onClick={() => setLightboxImage(null)}>
          <header className="share-guest-lightbox-header" onClick={e => e.stopPropagation()}>
            <span style={{ fontSize: 14, fontWeight: 700 }}>{lightboxImage.title}</span>
            <button
              className="share-guest-lightbox-close"
              onClick={() => setLightboxImage(null)}
              aria-label="ปิดภาพขยาย"
            >
              ✕
            </button>
          </header>

          <div className="share-guest-lightbox-body" onClick={e => e.stopPropagation()}>
            {isVideoTarget(lightboxImage) ? (
              <video src={lightboxImage.url} controls autoPlay loop muted playsInline preload="auto" aria-label={lightboxImage.title} />
            ) : (
              <img src={lightboxImage.url} alt={lightboxImage.title} />
            )}
          </div>

          <footer className="share-guest-lightbox-footer" onClick={e => e.stopPropagation()}>
            <button
              type="button"
              className="share-v2-lightbox-save"
              disabled={downloading}
              onClick={() => void handleSave(lightboxImage)}
            >
              {downloadProgress ?? (isVideoTarget(lightboxImage) ? 'บันทึกวิดีโอนี้' : 'บันทึกรูปนี้')}
            </button>
          </footer>
        </div>
      )}

      {/* On-Site Print Modal (only if print is enabled) */}
      {printEnabled && showPrintModal && (
        <PrintModal
          token={token}
          session={session}
          onClose={() => setShowPrintModal(false)}
          initialJob={printJob}
        />
      )}
    </main>
  );
}
