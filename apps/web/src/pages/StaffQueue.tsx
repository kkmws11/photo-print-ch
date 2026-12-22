import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { PrintJobDto, PrintJobStatus } from '@photo-booth/shared';
import * as api from '../api';
import { Brand } from '../components/Brand';
import { AdminLogin } from '../components/AdminLogin';
import { StaffScannerModal, extractJobId } from '../components/StaffScannerModal';
import {
  actionDescriptor,
  FILTER_TABS,
  formatClock,
  OVERFLOW_ACTIONS,
  OVERFLOW_LABELS,
  queueLabel,
  STATUS_META,
  visibleActionsFor,
  type FilterTab,
  type StaffActionId
} from './staffView';

export function StaffQueue() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [adminKey, setAdminKey] = useState<string>(() => sessionStorage.getItem('pb-admin-key') ?? '');
  const [unlocked, setUnlocked] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState<boolean>(false);

  // Queue state
  const [jobs, setJobs] = useState<PrintJobDto[]>([]);
  const [counts, setCounts] = useState({ total: 0, pendingScan: 0, queued: 0, completed: 0 });
  const [loading, setLoading] = useState<boolean>(true);
  const [filterTab, setFilterTab] = useState<FilterTab>('active');
  const [scanInput, setScanInput] = useState<string>('');
  const [toastMessage, setToastMessage] = useState<{ text: string; type: 'success' | 'info' | 'error' } | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [previewImage, setPreviewImage] = useState<{ url: string; title: string; job?: PrintJobDto } | null>(null);
  const [showScannerModal, setShowScannerModal] = useState<boolean>(false);
  const [printEnabled, setPrintEnabled] = useState<boolean>(false);
  const [toggleBusy, setToggleBusy] = useState<boolean>(false);
  const autoRefreshTimer = useRef<number | null>(null);

  const showToast = (text: string, type: 'success' | 'info' | 'error' = 'info') => {
    setToastMessage({ text, type });
    window.setTimeout(() => setToastMessage(null), 4000);
  };

  // Verify and unlock admin key
  const handleUnlock = async (keyToTest: string) => {
    if (!keyToTest.trim()) {
      setAuthError('กรุณากรอกรหัสผ่านผู้ดูแลระบบ');
      return;
    }
    setAuthBusy(true);
    setAuthError(null);
    try {
      // Test key by requesting print queue
      const data = await api.getStaffPrintQueue(keyToTest.trim());
      sessionStorage.setItem('pb-admin-key', keyToTest.trim());
      setAdminKey(keyToTest.trim());
      setUnlocked(true);
      setJobs(data.jobs);
      setCounts(data.counts);
      if (typeof data.printEnabled === 'boolean') {
        setPrintEnabled(data.printEnabled);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'รหัสผ่านไม่ถูกต้อง');
    } finally {
      setAuthBusy(false);
    }
  };

  // Try auto-unlock if key already in sessionStorage
  useEffect(() => {
    if (adminKey && !unlocked) {
      void handleUnlock(adminKey);
    }
  }, []);

  // Fetch Queue Data
  const loadQueue = async (silent = false) => {
    if (!adminKey || !unlocked) return;
    if (!silent) setLoading(true);
    try {
      const data = await api.getStaffPrintQueue(adminKey, filterTab);
      setJobs(data.jobs);
      setCounts(data.counts);
      if (typeof data.printEnabled === 'boolean') {
        setPrintEnabled(data.printEnabled);
      }
    } catch (err) {
      if (!silent) {
        showToast(err instanceof Error ? err.message : 'ไม่สามารถโหลดรายการคิวได้', 'error');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const handleTogglePrint = async () => {
    if (!adminKey || toggleBusy) return;
    setToggleBusy(true);
    try {
      const nextState = !printEnabled;
      await api.togglePrintEnabled(adminKey, nextState);
      setPrintEnabled(nextState);
      showToast(nextState ? 'เปิดรับคิวพิมพ์แล้ว' : 'ปิดรับคิวพิมพ์แล้ว', nextState ? 'success' : 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'เปลี่ยนสถานะคิวพิมพ์ไม่สำเร็จ', 'error');
    } finally {
      setToggleBusy(false);
    }
  };

  // Periodic polling every 3.5s for real-time queue synchronization
  useEffect(() => {
    if (!unlocked || !adminKey) return;

    void loadQueue(false);

    autoRefreshTimer.current = window.setInterval(() => {
      void loadQueue(true);
    }, 3500);

    return () => {
      if (autoRefreshTimer.current) clearInterval(autoRefreshTimer.current);
    };
  }, [unlocked, adminKey, filterTab]);

  // Handle URL query parameter `?scan=<id>` (e.g. from camera QR scan)
  useEffect(() => {
    const scanId = searchParams.get('scan');
    if (scanId && unlocked && adminKey) {
      const doScan = async () => {
        try {
          const updated = await api.scanStaffPrintQueue(adminKey, scanId);
          showToast(`✓ รับคิวพิมพ์เรียบร้อย! คิวที่ #${String(updated.queueNumber).padStart(3, '0')}`, 'success');
          // Clear query param so it doesn't rescan on refresh
          searchParams.delete('scan');
          setSearchParams(searchParams, { replace: true });
          void loadQueue(true);
        } catch (err) {
          showToast(err instanceof Error ? err.message : `ไม่สามารถสแกนคิว ${scanId} ได้`, 'error');
          searchParams.delete('scan');
          setSearchParams(searchParams, { replace: true });
        }
      };
      void doScan();
    }
  }, [searchParams, unlocked, adminKey]);

  // Resolve what the staff typed (or scanned) to a job id. Queue numbers are
  // printed on the tickets, so `007` has to work as well as the raw `PJ-xxxx`
  // id the QR encodes.
  const resolveJobId = (raw: string): string | null => {
    const code = raw.trim();
    if (!code) return null;
    const direct = jobs.find(job => job.id.toLowerCase() === code.toLowerCase());
    if (direct) return direct.id;
    const digits = code.replace(/^#/, '');
    if (/^\d+$/.test(digits)) {
      const byQueue = jobs.find(job => job.queueNumber === Number(digits));
      if (byQueue) return byQueue.id;
    }
    // Fall back to the raw value: the server also accepts a session token, and a
    // job outside the current filter must still be scannable.
    return extractJobId(code);
  };

  // Actions
  const handleScanJob = async (jobId: string) => {
    if (!adminKey) return;
    setActionBusyId(jobId);
    try {
      const updated = await api.scanStaffPrintQueue(adminKey, jobId);
      showToast(`รับคิวแล้ว · #${String(updated.queueNumber).padStart(3, '0')}`, 'success');
      void loadQueue(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการสแกน', 'error');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleCompleteJob = async (jobId: string, queueNum: number) => {
    if (!adminKey) return;
    setActionBusyId(jobId);
    try {
      await api.completeStaffPrintJob(adminKey, jobId);
      showToast(`พิมพ์เสร็จแล้ว · คิว #${String(queueNum).padStart(3, '0')}`, 'success');
      void loadQueue(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'ไม่สามารถอัปเดตสถานะได้', 'error');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleUpdateStatus = async (jobId: string, status: PrintJobStatus) => {
    if (!adminKey) return;
    setActionBusyId(jobId);
    try {
      await api.updateStaffPrintQueueStatus(adminKey, jobId, status);
      showToast('✓ อัปเดตสถานะเรียบร้อย', 'success');
      void loadQueue(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'ไม่สามารถอัปเดตสถานะได้', 'error');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleDeleteJob = async (jobId: string) => {
    if (!adminKey) return;
    if (!window.confirm('คุณต้องการลบคิวนี้ใช่หรือไม่?')) return;
    setActionBusyId(jobId);
    try {
      await api.deleteStaffPrintJob(adminKey, jobId);
      showToast('✓ ลบคิวเรียบร้อย', 'info');
      void loadQueue(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'ไม่สามารถลบรายการได้', 'error');
    } finally {
      setActionBusyId(null);
    }
  };

  // Submit scan from text input
  const handleScanInputSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = scanInput.trim();
    if (!code) return;
    setScanInput('');

    const targetId = resolveJobId(code);
    if (!targetId) {
      showToast('กรุณาสแกน QR หรือพิมพ์รหัสคิว เช่น 007', 'error');
      return;
    }
    await handleScanJob(targetId);
  };

  // One entry point for every button in the list, so a card never has to know
  // which handler it needs and the overflow menu closes itself.
  const runAction = async (action: StaffActionId, job: PrintJobDto) => {
    setOpenMenuId(null);
    switch (action) {
      case 'scan':
        await handleScanJob(job.id);
        return;
      case 'print':
      case 'reprint':
        handlePrintPhoto(job);
        return;
      case 'complete':
        await handleCompleteJob(job.id, job.queueNumber);
        return;
      case 'requeue':
        await handleUpdateStatus(job.id, 'queued');
        return;
      case 'delete':
        await handleDeleteJob(job.id);
        return;
    }
  };

  // Close the "…" menu on Escape or a click anywhere else.
  useEffect(() => {
    if (!openMenuId) return;
    const close = () => setOpenMenuId(null);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('click', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [openMenuId]);

  // Open print dialog for a specific photo (2 photos rotated 90°, stacked on one 4x6 sheet)
  const handlePrintPhoto = (job: PrintJobDto) => {
    if (!job.imageUrl) {
      showToast('ไม่พบไฟล์ภาพถ่ายสำหรับพิมพ์', 'error');
      return;
    }
    // The print document renders in an about:blank window, where a relative
    // "/api/..." path resolves to nothing and the sheet prints broken images.
    const imageUrl = /^https?:\/\//i.test(job.imageUrl)
      ? job.imageUrl
      : `${window.location.origin}${job.imageUrl.startsWith('/') ? '' : '/'}${job.imageUrl}`;
    const safeImageUrl = imageUrl.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      showToast('เบราว์เซอร์บล็อกหน้าต่างพิมพ์ กรุณาอนุญาตป๊อปอัป', 'error');
      return;
    }
    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>พิมพ์รูปภาพ 2 รูปต่อ 4x6 นิ้ว - คิว #${String(job.queueNumber).padStart(3, '0')}</title>
          <meta charset="utf-8" />
          <style>
            @page {
              size: 6in 4in;
              margin: 0;
            }
            *, *::before, *::after {
              box-sizing: border-box;
            }
            html, body {
              margin: 0;
              padding: 0;
              width: 152.4mm;
              height: 101.6mm;
              background: #ffffff;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            .print-sheet {
              width: 152.4mm;
              height: 101.6mm;
              max-width: 152.4mm;
              max-height: 101.6mm;
              display: grid;
              grid-template-columns: 152.4mm;
              grid-template-rows: 50.8mm 50.8mm;
              position: relative;
              overflow: hidden;
              background: #ffffff;
            }
            .photo-card {
              width: 152.4mm;
              height: 50.8mm;
              display: block;
              padding: 1.5mm;
              box-sizing: border-box;
              overflow: hidden;
              position: relative;
            }
            /* The composed final is a 1080x3200 portrait strip. Rotate it 90°
               CCW so its top edge faces left (photo 1 stays the leftmost frame,
               matching the reference print), then scale it to the slot. */
            .photo-card img {
              position: absolute;
              top: 50%;
              left: 50%;
              max-width: 47.8mm;
              max-height: 149.4mm;
              width: auto;
              height: auto;
              transform: translate(-50%, -50%) rotate(-90deg);
              image-rendering: -webkit-optimize-contrast;
              image-rendering: crisp-edges;
              display: block;
            }
            /* Faint Cutting Guide between the two strips */
            .cutting-line-h {
              position: absolute;
              left: 0;
              right: 0;
              top: 50.8mm;
              height: 0;
              border-top: 1px dashed rgba(0, 0, 0, 0.18);
              pointer-events: none;
              z-index: 10;
            }
            @media print {
              html, body {
                width: 152.4mm;
                height: 101.6mm;
              }
              .print-sheet {
                page-break-inside: avoid;
                page-break-after: avoid;
              }
            }
          </style>
        </head>
        <body>
          <div class="print-sheet">
            <div class="cutting-line-h"></div>

            <div class="photo-card">
              <img src="${safeImageUrl}" alt="" />
            </div>
            <div class="photo-card">
              <img src="${safeImageUrl}" alt="" />
            </div>
          </div>
          <script>
            (function() {
              var imgs = document.querySelectorAll('img');
              var remaining = imgs.length;
              var hasPrinted = false;
              function triggerPrint() {
                if (hasPrinted) return;
                hasPrinted = true;
                setTimeout(function() {
                  window.focus();
                  window.print();
                  window.close();
                }, 350);
              }
              function checkOne() {
                remaining--;
                if (remaining <= 0) {
                  triggerPrint();
                }
              }
              imgs.forEach(function(img) {
                if (img.complete && img.naturalWidth > 0) {
                  checkOne();
                } else {
                  img.addEventListener('load', checkOne);
                  img.addEventListener('error', checkOne);
                }
              });
              setTimeout(triggerPrint, 2500);
            })();
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  // Auth Gate Screen if not unlocked
  if (!unlocked) {
    return (
      <AdminLogin
        onUnlock={handleUnlock}
        busy={authBusy}
        error={authError}
        title="เข้าสู่ระบบคิวพิมพ์"
        subtitle="กรอกรหัสผ่านเพื่อจัดการคิวพิมพ์ภาพ"
      />
    );
  }

  return (
    <main className="staff-page">
      {/* Toast Alert */}
      {toastMessage && (
        <div className={`toast staff-toast is-${toastMessage.type}`} role="status">
          <span>{toastMessage.text}</span>
          <button type="button" onClick={() => setToastMessage(null)} aria-label="ปิดการแจ้งเตือน">
            ×
          </button>
        </div>
      )}

      {/* Alert Banner when Print System is Disabled */}
      {!printEnabled && (
        <aside className="staff-alert">
          <span>
            <strong>ปิดรับคิวพิมพ์อยู่</strong> (ผู้ร่วมงานจะไม่สามารถกดขอคิวพิมพ์จากมือถือได้)
          </span>
          <button
            type="button"
            className="staff-btn staff-btn-done"
            onClick={() => void handleTogglePrint()}
            disabled={toggleBusy}
          >
            เปิดรับคิวพิมพ์ →
          </button>
        </aside>
      )}

      {/* Compact top bar: identity on the left, state and exits on the right. */}
      <header className="staff-header">
        <div className="staff-header-left">
          <Brand compact />
          <div className="staff-header-title">
            <strong>จัดการคิวพิมพ์ภาพ</strong>
            <small>สแกน QR Code จากโทรศัพท์ลูกค้าเพื่อออกบัตรคิวและสั่งพิมพ์ภาพ</small>
          </div>
        </div>

        <nav className="staff-header-nav">
          <button
            type="button"
            className={`staff-toggle ${printEnabled ? 'is-on' : 'is-off'}`}
            onClick={() => void handleTogglePrint()}
            disabled={toggleBusy}
            aria-pressed={printEnabled}
            title="คลิกเพื่อเปิด/ปิดรับคิวพิมพ์รูปภาพ"
          >
            <span className="staff-toggle-dot" aria-hidden="true" />
            ระบบพิมพ์: {printEnabled ? 'เปิดรับคิว' : 'ปิดรับคิว'}
          </button>
          <button
            type="button"
            className="staff-nav-btn"
            onClick={() => void loadQueue(false)}
            title="รีเฟรชรายการคิวล่าสุด"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.19" />
            </svg>
            <span>รีเฟรช</span>
          </button>
          <Link to="/" className="staff-nav-btn" title="เปิดหน้าตู้ถ่ายภาพ">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 8.5h2.2l1.3-2h8.9l1.4 2H20a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9.5a1 1 0 0 1 1-1Z" />
              <circle cx="12" cy="13.4" r="3.4" />
            </svg>
            <span>หน้าตู้ถ่าย</span>
          </Link>
          <Link to="/settings" className="staff-nav-btn" title="เปิดหน้าตั้งค่าระบบ">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
            <span>ตั้งค่าระบบ</span>
          </Link>
          <button
            type="button"
            className="staff-nav-btn is-danger"
            title="ล็อกหน้าจอและกลับไปหน้าเข้าสู่ระบบ"
            onClick={() => {
              sessionStorage.removeItem('pb-admin-key');
              setAdminKey('');
              setUnlocked(false);
            }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            <span>ออกจากระบบ</span>
          </button>
        </nav>
      </header>

      {/* Control Bar: Fast Scanner & Search */}
      <section className="staff-panel">
        <div className="staff-scanbar">
          <button
            type="button"
            className="staff-btn-camera"
            onClick={() => setShowScannerModal(true)}
            title="เปิดกล้องอุปกรณ์เพื่อสแกน QR Code จากโทรศัพท์ลูกค้า"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
              <circle cx="12" cy="13" r="4" />
            </svg>
            <span>สแกน QR Code</span>
          </button>
          <form className="staff-scan-form" onSubmit={handleScanInputSubmit}>
            <div className="staff-scan-input-wrap">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="staff-scan-input-icon" aria-hidden="true">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                type="text"
                className="staff-scan-input"
                placeholder="สแกน QR หรือพิมพ์หมายเลขคิว เช่น 007 หรือ PJ-xxxx แล้วกด Enter"
                value={scanInput}
                onChange={e => setScanInput(e.target.value)}
                aria-label="รหัสคิวหรือ QR ที่ต้องการสแกน"
              />
            </div>
            <button type="submit" className="staff-btn-primary">
              ค้นหา / รับคิว
            </button>
          </form>
        </div>

        <nav className="staff-tabs" aria-label="กรองรายการคิว">
          {FILTER_TABS.map(tab => (
            <button
              key={tab.id}
              type="button"
              className={`staff-tab ${filterTab === tab.id ? 'is-active' : ''}`}
              aria-pressed={filterTab === tab.id}
              onClick={() => setFilterTab(tab.id)}
            >
              {tab.id === 'active' && (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polyline points="6 9 6 2 18 2 18 9" />
                  <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                  <rect x="6" y="14" width="12" height="8" rx="1" />
                </svg>
              )}
              {tab.id === 'pending_scan' && (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="10" />
                  <polyline points="12 6 12 12 16 14" />
                </svg>
              )}
              {tab.id === 'completed' && (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              )}
              {tab.id === 'all' && (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <line x1="8" y1="6" x2="21" y2="6" />
                  <line x1="8" y1="12" x2="21" y2="12" />
                  <line x1="8" y1="18" x2="21" y2="18" />
                  <line x1="3" y1="6" x2="3.01" y2="6" />
                  <line x1="3" y1="12" x2="3.01" y2="12" />
                  <line x1="3" y1="18" x2="3.01" y2="18" />
                </svg>
              )}
              <span>{tab.label}</span>
              <b>{counts[tab.countKey]}</b>
            </button>
          ))}
        </nav>
      </section>

      {/* Queue List Grid */}
      <section className="staff-queue">
        {loading && jobs.length === 0 && <p className="staff-empty">กำลังโหลดรายการคิว…</p>}

        {!loading && jobs.length === 0 && (
          <div className="staff-empty">
            <div className="staff-empty-icon" aria-hidden="true">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 8.5h2.2l1.3-2h8.9l1.4 2H20a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9.5a1 1 0 0 1 1-1Z" />
                <circle cx="12" cy="13.4" r="3.4" />
              </svg>
            </div>
            <strong>ไม่มีรายการในหมวดนี้</strong>
            <p>เมื่อลูกค้าขอคิวพิมพ์ภาพจากโทรศัพท์ รายการจะปรากฏที่นี่แบบเรียลไทม์</p>
          </div>
        )}

        {jobs.map(job => {
          const isBusy = actionBusyId === job.id;
          const meta = STATUS_META[job.status];
          const actions = visibleActionsFor(job.status);
          const overflow = OVERFLOW_ACTIONS[job.status] ?? [];
          const isMenuOpen = openMenuId === job.id;

          return (
            <article key={job.id} className={`staff-card tone-${meta.tone} ${isBusy ? 'is-busy' : ''}`}>
              <div className="staff-card-header">
                <div className="staff-card-num-group">
                  <span className="staff-card-num-kicker">คิว</span>
                  <strong className="staff-card-num">{queueLabel(job.queueNumber)}</strong>
                </div>
                <span className={`staff-badge tone-${meta.tone}`}>{meta.label}</span>
              </div>

              <div
                className="staff-card-thumb-wrap"
                role="button"
                tabIndex={0}
                onClick={() => {
                  if (job.imageUrl) setPreviewImage({ url: job.imageUrl, title: `ภาพคิว ${queueLabel(job.queueNumber)}`, job });
                }}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (job.imageUrl) setPreviewImage({ url: job.imageUrl, title: `ภาพคิว ${queueLabel(job.queueNumber)}`, job });
                  }
                }}
                title={job.imageUrl ? 'คลิกเพื่อดูภาพขนาดเต็ม' : 'ยังไม่มีไฟล์ภาพ'}
              >
                {job.imageUrl ? (
                  <>
                    <img className="staff-card-thumb-img" src={job.imageUrl} alt={`ภาพคิว ${job.queueNumber}`} loading="lazy" />
                    <div className="staff-card-thumb-overlay" aria-hidden="true">
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="11" cy="11" r="8" />
                        <line x1="21" y1="21" x2="16.65" y2="16.65" />
                        <line x1="11" y1="8" x2="11" y2="14" />
                        <line x1="8" y1="11" x2="14" y2="11" />
                      </svg>
                    </div>
                  </>
                ) : (
                  <div className="staff-card-thumb-empty">
                    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                      <circle cx="8.5" cy="8.5" r="1.5" />
                      <polyline points="21 15 16 10 5 21" />
                    </svg>
                    <span>ยังไม่มีภาพ</span>
                  </div>
                )}
              </div>

              <div className="staff-card-info">
                <p>
                  ขอเมื่อ {formatClock(job.createdAt)} น.
                  {job.scannedAt ? ` · สแกน ${formatClock(job.scannedAt)} น.` : ''}
                </p>
                {typeof job.queueAhead === 'number' && job.queueAhead > 0 && (
                  <small>รออีก {job.queueAhead} คิวก่อนหน้า</small>
                )}
              </div>

              <div className="staff-card-actions">
                {actions.map(action => {
                  const descriptor = actionDescriptor(action);
                  if (!descriptor) return null;
                  return (
                    <button
                      key={action}
                      type="button"
                      className={`staff-btn staff-btn-${descriptor.variant}`}
                      disabled={isBusy}
                      onClick={() => void runAction(action, job)}
                    >
                      {(action === 'print' || action === 'reprint') && (
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <polyline points="6 9 6 2 18 2 18 9" />
                          <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                          <rect x="6" y="14" width="12" height="8" rx="1" />
                        </svg>
                      )}
                      {action === 'scan' && (
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <rect x="3" y="3" width="7" height="7" rx="1" />
                          <rect x="14" y="3" width="7" height="7" rx="1" />
                          <rect x="14" y="14" width="7" height="7" rx="1" />
                          <rect x="3" y="14" width="7" height="7" rx="1" />
                        </svg>
                      )}
                      {action === 'complete' && (
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                      )}
                      <span>{descriptor.label}</span>
                    </button>
                  );
                })}

                {overflow.length > 0 && (
                  <div className="staff-menu">
                    <button
                      type="button"
                      className="staff-btn-icon"
                      aria-haspopup="menu"
                      aria-expanded={isMenuOpen}
                      aria-label={`ตัวเลือกเพิ่มเติมสำหรับคิว ${queueLabel(job.queueNumber)}`}
                      onClick={event => {
                        event.stopPropagation();
                        setOpenMenuId(isMenuOpen ? null : job.id);
                      }}
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <circle cx="12" cy="12" r="2" />
                        <circle cx="19" cy="12" r="2" />
                        <circle cx="5" cy="12" r="2" />
                      </svg>
                    </button>
                    {isMenuOpen && (
                      <div className="staff-menu-pop" role="menu">
                        {overflow.map(action => (
                          <button
                            key={action}
                            type="button"
                            role="menuitem"
                            className={`staff-menu-item ${action === 'delete' ? 'is-danger' : ''}`}
                            disabled={isBusy}
                            onClick={event => {
                              event.stopPropagation();
                              void runAction(action, job);
                            }}
                          >
                            {OVERFLOW_LABELS[action]}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </section>

      {/* Lightbox Image Preview Modal */}
      {previewImage && (
        <div className="staff-lightbox-overlay" onClick={() => setPreviewImage(null)} role="dialog" aria-modal="true">
          <header className="staff-lightbox-header" onClick={e => e.stopPropagation()}>
            <span className="staff-lightbox-title">{previewImage.title}</span>
            <div className="staff-lightbox-actions">
              {previewImage.job && (
                <button
                  type="button"
                  className="staff-btn staff-btn-print"
                  style={{ minWidth: 120, height: 38 }}
                  onClick={() => {
                    if (previewImage.job) handlePrintPhoto(previewImage.job);
                  }}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polyline points="6 9 6 2 18 2 18 9" />
                    <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                    <rect x="6" y="14" width="12" height="8" rx="1" />
                  </svg>
                  <span>พิมพ์รูปนี้ (2 รูป / 4x6)</span>
                </button>
              )}
              <button
                type="button"
                className="print-modal-close-btn"
                onClick={() => setPreviewImage(null)}
                aria-label="ปิดภาพตัวอย่าง"
              >
                ✕
              </button>
            </div>
          </header>
          <div className="staff-lightbox-body" onClick={e => e.stopPropagation()}>
            <img src={previewImage.url} alt={previewImage.title} />
          </div>
        </div>
      )}

      {/* Camera QR Scanner Modal */}
      <StaffScannerModal
        isOpen={showScannerModal}
        onClose={() => setShowScannerModal(false)}
        onScan={async (jobId) => {
          await handleScanJob(jobId);
        }}
      />
    </main>
  );
}
