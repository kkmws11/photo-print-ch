import { useState } from 'react';

const CameraMark = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 8.5h2.2l1.3-2h8.9l1.4 2H20a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9.5a1 1 0 0 1 1-1Z" />
    <circle cx="12" cy="13.4" r="3.4" />
  </svg>
);

const KeyIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <circle cx="8" cy="12" r="3.5" stroke="currentColor" strokeWidth="1.8" />
    <path d="M11.5 12H20m-4 0v3m4-3v2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const EyeIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6S2.5 12 2.5 12Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.8" />
  </svg>
);

const EyeOffIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M3 3l18 18M10.6 6.1A10.5 10.5 0 0 1 12 6c6 0 9.5 6 9.5 6a16 16 0 0 1-3 3.7M6.6 6.6C3.7 8.6 2.5 12 2.5 12s3.5 6 9.5 6a9 9 0 0 0 4.4-1.1" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

interface AdminLoginProps {
  onUnlock: (key: string) => Promise<void>;
  busy?: boolean;
  error?: string | null;
  title?: string;
  subtitle?: string;
}

export function AdminLogin({
  onUnlock,
  busy = false,
  error = null,
  title = 'เข้าสู่ระบบ',
  subtitle = 'กรอกรหัสผ่านเพื่อเข้าใช้งาน'
}: AdminLoginProps) {
  const [inputKey, setInputKey] = useState('');
  const [showKey, setShowKey] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void onUnlock(inputKey);
  };

  return (
    <main className="admin-login" aria-labelledby="admin-login-title">
      <div className="admin-login__container">
        <div className="admin-login__brand-header">
          <span className="admin-login__mark" aria-hidden="true">
            <CameraMark />
          </span>
          <div className="admin-login__brand-text">
            <strong>PHOTO BOOTH</strong>
            <small>Control Console</small>
          </div>
        </div>

        <form className="admin-login__card" onSubmit={handleSubmit}>
          <h1 id="admin-login-title">{title}</h1>
          <p className="admin-login__subtitle">{subtitle}</p>

          <label className="admin-login__field-label" htmlFor="admin-password">รหัสผ่าน</label>
          <div className="admin-login__field">
            <span className="admin-login__field-icon"><KeyIcon /></span>
            <input
              id="admin-password"
              autoFocus
              type={showKey ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="กรอกรหัสผ่าน"
              value={inputKey}
              onChange={e => setInputKey(e.target.value)}
              aria-invalid={error ? 'true' : 'false'}
              aria-describedby={error ? 'admin-login-error' : undefined}
            />
            <button
              type="button"
              className="admin-login__password-toggle"
              onClick={() => setShowKey(v => !v)}
              aria-label={showKey ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
              aria-pressed={showKey}
            >
              {showKey ? <EyeOffIcon /> : <EyeIcon />}
            </button>
          </div>

          {error && (
            <div id="admin-login-error" className="admin-login__error" role="alert">
              {error}
            </div>
          )}

          <button className="admin-login__submit" type="submit" disabled={busy} aria-busy={busy}>
            {busy ? (
              <>
                <span className="admin-login__spinner" aria-hidden="true" />
                กำลังตรวจสอบ…
              </>
            ) : (
              'เข้าสู่ระบบ'
            )}
          </button>

          <p className="admin-login__card-note">
            สำหรับเจ้าของร้านเท่านั้น · โปรดออกจากระบบเมื่อใช้งานเสร็จ
          </p>
        </form>
      </div>
    </main>
  );
}
