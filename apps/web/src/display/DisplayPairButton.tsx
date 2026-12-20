import { useEffect, useState, type FormEvent } from 'react';
import { normalizeDisplayCode, useDisplayLinkStore } from './link';

const CastIcon = ({ size = 20 }: { size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 8V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-7" />
    <path d="M3 12a6 6 0 0 1 6 6" />
    <path d="M3 15.5a2.5 2.5 0 0 1 2.5 2.5" />
    <circle cx="3.5" cy="20.5" r="0.8" fill="currentColor" stroke="none" />
  </svg>
);

const statusText = (connection: string, displayOnline: boolean, code: string | null) => {
  if (connection === 'idle' || !code) return { tone: 'idle', text: 'ยังไม่ได้เชื่อมต่อจอพรีวิว' };
  if (connection === 'connecting') return { tone: 'wait', text: 'กำลังเชื่อมต่อ…' };
  if (connection === 'reconnecting') return { tone: 'warn', text: 'ขาดการเชื่อมต่อ กำลังลองใหม่อัตโนมัติ…' };
  if (!displayOnline) return { tone: 'wait', text: `เชื่อมต่อเซิร์ฟเวอร์แล้ว — รอจอพรีวิวที่ใช้รหัส ${code} เปิดอยู่` };
  return { tone: 'ok', text: 'เชื่อมต่อจอพรีวิวแล้ว' };
};

export function DisplayPairButton() {
  const code = useDisplayLinkStore(s => s.code);
  const connection = useDisplayLinkStore(s => s.connection);
  const displayOnline = useDisplayLinkStore(s => s.displayOnline);
  const connect = useDisplayLinkStore(s => s.connect);
  const disconnect = useDisplayLinkStore(s => s.disconnect);
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');

  useEffect(() => {
    if (open) setInput(code ?? '');
  }, [open, code]);

  const normalized = normalizeDisplayCode(input);
  const status = statusText(connection, displayOnline, code);
  const linked = connection === 'open' && displayOnline;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (normalized.length !== 4) return;
    connect(normalized);
  };

  return (
    <>
      <button
        type="button"
        className={`display-pair-fab${linked ? ' is-linked' : ''}`}
        onClick={() => setOpen(true)}
        aria-label="เชื่อมต่อจอพรีวิว"
        title="เชื่อมต่อจอพรีวิว"
      >
        <CastIcon size={20} />
        <span className={`display-pair-fab__dot ${linked ? 'is-on' : ''}`} aria-hidden="true" />
      </button>

      {open && (
        <div
          className="display-pair-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="display-pair-title"
          onClick={event => { if (event.target === event.currentTarget) setOpen(false); }}
        >
          <div className="display-pair-card">
            <div className="display-pair-card__head">
              <h2 id="display-pair-title">เชื่อมต่อจอพรีวิว</h2>
              <button type="button" className="display-pair-card__close" onClick={() => setOpen(false)} aria-label="ปิด">
                ✕
              </button>
            </div>

            <p className="display-pair-card__hint">
              เปิดหน้า <code>/display</code> บนจอพรีวิว (ทีวี/มอนิเตอร์) แล้วกรอกรหัส 4 หลักที่แสดงบนจอนั้นที่นี่
              ระบบจะเชื่อมต่อผ่านเครือข่ายภายในเท่านั้น
            </p>

            <form onSubmit={submit} className="display-pair-form">
              <label className="display-pair-form__label" htmlFor="display-pair-code">รหัสจอพรีวิว</label>
              <input
                id="display-pair-code"
                className="display-pair-form__input"
                value={input}
                onChange={event => setInput(normalizeDisplayCode(event.target.value))}
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]*"
                maxLength={4}
                placeholder="0000"
                aria-label="รหัสจอพรีวิว 4 หลัก"
              />
              <button
                type="submit"
                className="display-pair-form__submit"
                disabled={normalized.length !== 4}
              >
                {code === normalized && connection !== 'idle' ? 'เชื่อมต่อใหม่' : 'เชื่อมต่อ'}
              </button>
            </form>

            <div className={`display-pair-status is-${status.tone}`} role="status" aria-live="polite">
              <i aria-hidden="true" />
              <span>{status.text}</span>
            </div>

            {code && (
              <button
                type="button"
                className="display-pair-card__disconnect"
                onClick={() => { disconnect(); setInput(''); }}
              >
                ยกเลิกการเชื่อมต่อจอนี้
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
