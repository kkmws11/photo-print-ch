import { useEffect, useRef, useState } from 'react';
import type { PrintJobDto, PublicSessionDto } from '@photo-booth/shared';
import * as api from '../api';
import { QR } from './QR';

interface PrintModalProps {
  token: string;
  session: PublicSessionDto;
  onClose: () => void;
  initialJob?: PrintJobDto | null;
}

// Simple pleasant chime via Web Audio API when printing completes
function playCompletionChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, start: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.2, start + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration);
    };

    // Play 3 ascending celebratory notes
    playTone(523.25, now, 0.3); // C5
    playTone(659.25, now + 0.15, 0.3); // E5
    playTone(783.99, now + 0.3, 0.5); // G5
  } catch {
    // Ignore audio autoplay restrictions
  }
}

export function PrintModal({ token, session, onClose, initialJob }: PrintModalProps) {
  const [job, setJob] = useState<PrintJobDto | null>(initialJob ?? null);
  const [staffScanUrl, setStaffScanUrl] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(!initialJob);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const previousStatusRef = useRef<string | null>(initialJob?.status ?? null);

  // Initialize or fetch print job
  useEffect(() => {
    let cancelled = false;

    const initPrintJob = async () => {
      try {
        setLoading(true);
        setError(null);

        // First check existing status
        const statusData = await api.getPrintStatus(token);
        if (cancelled) return;

        if (statusData.printJob) {
          setJob(statusData.printJob);
          setStaffScanUrl(statusData.staffScanUrl || `${window.location.origin}/staff?scan=${statusData.printJob.id}`);
          previousStatusRef.current = statusData.printJob.status;
        } else if (statusData.printEnabled === false) {
          setError('ขณะนี้ระบบพิมพ์ภาพปิดให้บริการชั่วคราว');
          return;
        } else {
          // If no existing job, request a new print job
          const reqData = await api.requestPrintJob(token);
          if (cancelled) return;
          setJob(reqData.printJob);
          setStaffScanUrl(reqData.staffScanUrl || `${window.location.origin}/staff?scan=${reqData.printJob.id}`);
          previousStatusRef.current = reqData.printJob.status;
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'ส่งคำขอพิมพ์ภาพไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void initPrintJob();

    return () => {
      cancelled = true;
    };
  }, [token, retry]);

  // Real-time EventSource connection + polling fallback
  useEffect(() => {
    let es: EventSource | null = null;
    let pollTimer: number | null = null;
    let cancelled = false;

    try {
      es = new EventSource(`/api/public/${encodeURIComponent(token)}/print-status/stream`);

      es.onmessage = event => {
        if (cancelled || !event.data) return;
        try {
          const updatedJob = JSON.parse(event.data) as PrintJobDto | null;
          if (updatedJob) {
            setJob(prev => {
              if (prev?.status !== 'completed' && updatedJob.status === 'completed') {
                playCompletionChime();
              }
              return updatedJob;
            });
            previousStatusRef.current = updatedJob.status;
          }
        } catch {
          // Ignore json parse error
        }
      };

      es.onerror = () => {
        // EventSource will auto-reconnect, but we have polling backup as well
      };
    } catch {
      // EventSource failed to initialize
    }

    // Polling fallback every 3 seconds
    const poll = async () => {
      if (cancelled) return;
      try {
        if (es?.readyState === EventSource.OPEN) return;
        const data = await api.getPrintStatus(token);
        if (!cancelled && data.printJob) {
          setJob(prev => {
            if (prev?.status !== 'completed' && data.printJob?.status === 'completed') {
              playCompletionChime();
            }
            return data.printJob;
          });
          previousStatusRef.current = data.printJob.status;
        }
      } catch {
        // Ignore polling error
      } finally {
        if (!cancelled) pollTimer = window.setTimeout(poll, 3000);
      }
    };

    pollTimer = window.setTimeout(poll, 3000);

    return () => {
      cancelled = true;
      if (es) es.close();
      if (pollTimer) clearTimeout(pollTimer);
    };
  }, [token]);

  const qrValue = staffScanUrl || (job ? `${window.location.origin}/staff?scan=${job.id}` : '');

  const getHeaderTitle = () => {
    if (job?.status === 'completed') return 'พิมพ์ภาพเสร็จแล้ว';
    if (job?.status === 'queued' || job?.status === 'printing') return 'คิวพิมพ์ภาพถ่าย';
    return 'พิมพ์ภาพถ่าย';
  };

  return (
    <div className="print-modal-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="print-modal-heading">
      <div className="print-modal-card" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <header className="print-modal-header">
          <h2 id="print-modal-heading">{getHeaderTitle()}</h2>
          <button
            type="button"
            className="print-modal-close-btn"
            onClick={onClose}
            aria-label="ปิด"
          >
            ✕
          </button>
        </header>

        {/* Content Body */}
        <div className="print-modal-body">
          {loading && !job && (
            <div className="print-modal-loading">
              <p>กำลังเตรียมข้อมูลคิวพิมพ์…</p>
            </div>
          )}

          {error && (
            <div className="print-modal-error">
              <p>{error}</p>
              <button
                type="button"
                className="share-v2-primary print-modal-btn"
                onClick={() => setRetry(value => value + 1)}
              >
                ลองใหม่อีกครั้ง
              </button>
            </div>
          )}

          {job && (
            <>
              {/* STATE 1: Waiting for Staff to Scan (แสดง QR ให้เจ้าหน้าที่) */}
              {job.status === 'pending_scan' && (
                <div className="print-modal-content">
                  <p className="print-modal-desc">
                    แสดง QR Code นี้ให้เจ้าหน้าที่สแกนเพื่อรับคิวพิมพ์ภาพ
                  </p>

                  <div className="print-qr-box">
                    {qrValue ? (
                      <QR value={qrValue} size={220} />
                    ) : (
                      <div style={{ width: 220, height: 220, background: '#f4f4f5' }} />
                    )}
                  </div>

                  <div className="print-modal-meta">
                    รหัสอ้างอิง: <code>{job.id}</code>
                  </div>

                  <p className="print-modal-status-text">
                    <span className="print-modal-status-dot" aria-hidden="true" />
                    <span>กำลังรอเจ้าหน้าที่สแกนรับคิว…</span>
                  </p>
                </div>
              )}

              {/* STATE 2: Queued or Printing (แสดงคิว) */}
              {(job.status === 'queued' || job.status === 'printing') && (
                <div className="print-modal-content">
                  <span className="print-queue-label">หมายเลขคิวของคุณ</span>
                  <div className="print-queue-num">
                    #{String(job.queueNumber).padStart(3, '0')}
                  </div>

                  <div className="print-queue-status">
                    {job.status === 'printing' ? (
                      <span>กำลังพิมพ์ภาพถ่ายของคุณ…</span>
                    ) : (
                      <span>
                        {(job.queueAhead ?? 0) > 0
                          ? `รออีก ${job.queueAhead} คิวก่อนหน้า`
                          : 'กำลังเตรียมพร้อมสำหรับคิวนี้'}
                      </span>
                    )}
                  </div>

                  <p className="print-modal-note">
                    เมื่อพิมพ์เสร็จ ระบบจะส่งเสียงแจ้งเตือนและอัปเดตหน้าจอทันที กรุณารอรับภาพที่จุดบริการ
                  </p>
                </div>
              )}

              {/* STATE 3: Completed (เสร็จสิ้น) */}
              {job.status === 'completed' && (
                <div className="print-modal-content">
                  <div className="print-complete-icon" aria-hidden="true">✓</div>
                  <span className="print-queue-label">หมายเลขคิว</span>
                  <div className="print-queue-num">
                    #{String(job.queueNumber).padStart(3, '0')}
                  </div>
                  <p className="print-modal-desc">
                    ภาพถ่ายพิมพ์เสร็จเรียบร้อยแล้ว แจ้งหมายเลขคิวด้านบนเพื่อรับภาพตัวจริงได้ที่จุดบริการ
                  </p>
                  <button
                    type="button"
                    className="share-v2-primary print-modal-btn"
                    onClick={onClose}
                  >
                    ปิดหน้าต่าง
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
