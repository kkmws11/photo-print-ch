import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as api from '../api';
import { Brand } from '../components/Brand';
import { Button, EmptyError, Loader } from '../components/Primitives';
import { AdminLogin } from '../components/AdminLogin';
import { useBoothStore } from '../booth/store';
import { loadCatalog } from '../catalog';
import type { Catalog } from '../catalog';

export function Launcher() {
  const navigate = useNavigate();

  // Authentication state for Landing page
  const [adminKey, setAdminKey] = useState<string>(() => sessionStorage.getItem('pb-admin-key') ?? '');
  const [unlocked, setUnlocked] = useState<boolean>(false);
  const [authBusy, setAuthBusy] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const config = useBoothStore(s => s.config);
  const configure = useBoothStore(s => s.configure);
  const start = useBoothStore(s => s.start);
  const busy = useBoothStore(s => s.busy);
  const error = useBoothStore(s => s.error);
  const setError = useBoothStore(s => s.setError);
  const [ready, setReady] = useState(false);
  const [catalog, setCatalog] = useState<Catalog | null>(null);

  // Verify admin key
  const handleUnlock = async (keyToVerify: string) => {
    if (!keyToVerify.trim()) {
      setAuthError('กรุณากรอกรหัสผ่านเพื่อเข้าใช้งานตู้ถ่ายภาพ');
      return;
    }
    setAuthBusy(true);
    setAuthError(null);
    try {
      await api.getSettings(keyToVerify.trim());
      sessionStorage.setItem('pb-admin-key', keyToVerify.trim());
      setAdminKey(keyToVerify.trim());
      setUnlocked(true);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'รหัสผ่านไม่ถูกต้อง');
    } finally {
      setAuthBusy(false);
    }
  };

  // Auto-check stored key
  useEffect(() => {
    if (adminKey && !unlocked) {
      void handleUnlock(adminKey);
    }
  }, []);

  useEffect(() => {
    if (!unlocked) return;
    Promise.all([api.getConfig(), loadCatalog()])
      .then(([value, loaded]) => {
        configure(value);
        setCatalog(loaded);
        setReady(true);
      })
      .catch(cause => setError(cause.message));
  }, [unlocked, configure, setError]);

  const launch = async () => {
    if (!ready) return;
    const url = new URL('/booth', window.location.origin).toString();
    const booth = window.open(url, 'photo-booth-kiosk');
    if (!booth) {
      setError('เบราว์เซอร์บล็อกหน้าต่างตู้ถ่ายภาพ กรุณาอนุญาตป๊อปอัปแล้วกดเริ่มอีกครั้ง');
      return;
    }
    try {
      const layouts = (await loadCatalog()).layouts;
      const layout = layouts.find(item => item.id === config?.defaultLayout) ?? layouts[0];
      if (!layout) throw new Error('ยังไม่มีการตั้งค่ารูปแบบภาพ');
      const previousId = useBoothStore.getState().session?.id;
      await start(layout);
      const started = useBoothStore.getState();
      if (!started.session || started.session.id === previousId || !started.layout) {
        throw new Error(started.error ?? '???????????????????????????');
      }
      const payload = { session: useBoothStore.getState().session, layout: useBoothStore.getState().layout };
      try { localStorage.setItem('pb:active-session', JSON.stringify(payload)); } catch { /* The open booth still receives the session. */ }
      booth.postMessage({ type: 'photo-booth:session', payload }, window.location.origin);
      booth.focus();
      navigate('/staff');
    } catch (cause) {
      booth.close();
      setError(cause instanceof Error ? cause.message : 'ไม่สามารถเปิดตู้ถ่ายภาพได้');
    }
  };

  // Password Unlock Gate for Landing page
  if (!unlocked) {
    return (
      <AdminLogin
        onUnlock={handleUnlock}
        busy={authBusy}
        error={authError}
        title="เข้าสู่ระบบ"
        subtitle="กรอกรหัสผ่านเพื่อเข้าใช้งานระบบตู้ถ่ายภาพ"
      />
    );
  }

  return (
    <main className="launcher">
      <header>
        <Brand />
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="operator-chip">ผู้ดูแลระบบ</span>
          <button
            type="button"
            className="staff-nav-btn"
            style={{ color: '#b91c1c', fontSize: 12 }}
            onClick={() => {
              sessionStorage.removeItem('pb-admin-key');
              setAdminKey('');
              setUnlocked(false);
            }}
          >
            ออกจากระบบ
          </button>
        </div>
      </header>

      <section className="launcher-panel">
        <p className="eyebrow">{config?.event.name ?? 'ตู้ถ่ายภาพ'}</p>
        <h1>แผงควบคุมตู้ถ่ายภาพ</h1>
        <p className="lede">
          เริ่มเปิดหน้าจอถ่ายภาพสำหรับลูกค้า จัดการคิวพิมพ์ หรือปรับแต่งการตั้งค่าระบบ
        </p>

        <div className="launcher-actions">
          <Button onClick={launch} disabled={!ready || busy} style={{ minHeight: 52, padding: '0 32px', fontSize: 16 }}>
            {busy ? 'กำลังเตรียมตู้…' : 'เปิดหน้าจอถ่ายภาพ (Kiosk)'}
          </Button>
          <Button variant="secondary" onClick={() => navigate('/staff')}>
            รายการคิวพิมพ์
          </Button>
          <Button variant="ghost" onClick={() => navigate('/settings')}>
            ตั้งค่าระบบ
          </Button>
        </div>

        {!ready && !error && <Loader label="กำลังตรวจสอบการเชื่อมต่อเซิร์ฟเวอร์…" />}
        {error && <EmptyError onRetry={() => setError(null)}>{error}</EmptyError>}
      </section>
    </main>
  );
}
