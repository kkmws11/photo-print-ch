import { useMemo, type ButtonHTMLAttributes, type PropsWithChildren, type ReactNode } from 'react';

/* --------------------------------------------------------------------------
 * Shared booth UI primitives.
 *
 * Every /booth screen composes these so the header, buttons, chips and states
 * stay identical from the landing page through to the QR result. The styles
 * live in styles-booth.css and are scoped by the `pb-` prefix.
 * -------------------------------------------------------------------------- */

export type BoothStep = 1 | 2 | 3 | 4;

const STEPS: ReadonlyArray<{ id: BoothStep; label: string }> = [
  { id: 1, label: 'ถ่าย' },
  { id: 2, label: 'ตรวจรูป' },
  { id: 3, label: 'ตกแต่ง' },
  { id: 4, label: 'รับภาพ' }
];

import { useBoothStore } from './store';
import { brandingLogoUrls, brandingText } from '@photo-booth/shared';

export function Brand({ compact = false }: { compact?: boolean }) {
  const branding = useBoothStore(state => state.config?.branding);
  // Selector output must be referentially stable for useSyncExternalStore,
  // so the derived list is memoised rather than built inline.
  const logos = useMemo(() => brandingLogoUrls(branding), [branding]);
  const brandText = useMemo(() => brandingText(branding), [branding]);

  if (logos.length > 0) {
    return (
      <div
        className={`pb-brand pb-brand--logos${logos.length > 1 ? ' pb-brand--multi' : ''}`}
        aria-label="โลโก้ของตู้ถ่ายภาพ"
      >
        {logos.map((logo, index) => (
          <img
            key={`${index}-${logo.slice(0, 48)}`}
            className="pb-brand__logo"
            src={logo}
            alt={logos.length > 1 ? `โลโก้ของตู้ถ่ายภาพ ${index + 1}` : 'โลโก้ของตู้ถ่ายภาพ'}
            draggable={false}
          />
        ))}
        {brandText ? <span className="pb-brand__tag">{brandText}</span> : null}
      </div>
    );
  }

  if (brandText) {
    return (
      <div className="pb-brand" aria-label={brandText}>
        <span className="pb-brand__tag">{brandText}</span>
      </div>
    );
  }

  return (
    <div className="pb-brand" aria-label="PHOTO BOOTH">
      <span className="pb-brand__mark" aria-hidden="true">
        <svg viewBox="0 0 24 24" width={compact ? 17 : 19} height={compact ? 17 : 19} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 8.5h2.2l1.3-2h8.9l1.4 2H20a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9.5a1 1 0 0 1 1-1Z" />
          <circle cx="12" cy="13.4" r="3.4" />
        </svg>
      </span>
      <span className="pb-brand__text">
        <strong>PHOTO BOOTH</strong>
      </span>
    </div>
  );
}

export function StepIndicator({ current }: { current: BoothStep }) {
  return (
    <nav className="pb-steps" aria-label={`ขั้นตอนที่ ${current} จาก 4: ${STEPS[current - 1]?.label ?? ''}`}>
      {STEPS.map((step, index) => {
        const state = step.id === current ? 'is-active' : step.id < current ? 'is-done' : '';
        return (
          <span key={step.id} style={{ display: 'contents' }}>
            <span className={`pb-step ${state}`} aria-current={step.id === current ? 'step' : undefined}>
              <span className="pb-step__dot" aria-hidden="true">
                {step.id < current ? '✓' : step.id}
              </span>
              <span className="pb-step__label">{step.label}</span>
            </span>
            {index < STEPS.length - 1 && <span className="pb-step__line" aria-hidden="true" />}
          </span>
        );
      })}
    </nav>
  );
}

export function StatusChip({
  tone = 'neutral',
  children,
  dot = true
}: PropsWithChildren<{ tone?: 'neutral' | 'good' | 'bad' | 'warn'; dot?: boolean }>) {
  return (
    <span className={`pb-chip ${tone === 'good' ? 'pb-chip--good' : tone === 'bad' ? 'pb-chip--bad' : tone === 'warn' ? 'pb-chip--warn' : ''}`}>
      {dot && <i className="pb-chip__dot" aria-hidden="true" />}
      {children}
    </span>
  );
}

export function BoothHeader({
  eyebrow,
  title,
  subtitle,
  step,
  status,
  actions
}: {
  eyebrow?: string;
  title?: string;
  subtitle?: string;
  step?: BoothStep;
  status?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="pb-header">
      <div className="pb-header__left">
        <Brand compact />
        {title && (
          <div className="pb-header__title">
            {eyebrow && <span className="pb-eyebrow">{eyebrow}</span>}
            <h1>{title}</h1>
            {subtitle && <p>{subtitle}</p>}
          </div>
        )}
      </div>
      <div className="pb-header__right">
        {step && <StepIndicator current={step} />}
        {status}
        {actions}
      </div>
    </header>
  );
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'md' | 'lg' | 'sm';
  block?: boolean;
};

export function Btn({
  variant = 'secondary',
  size = 'md',
  block = false,
  className = '',
  children,
  ...props
}: BtnProps) {
  const classes = [
    'pb-btn',
    `pb-btn--${variant}`,
    size === 'lg' ? 'pb-btn--lg' : size === 'sm' ? 'pb-btn--sm' : '',
    block ? 'pb-btn--block' : '',
    className
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <button className={classes} {...props}>
      {children}
    </button>
  );
}

export function Loader({ label = 'กำลังเตรียม…' }: { label?: string }) {
  return (
    <span className="pb-loader" role="status" aria-live="polite">
      <span className="pb-loader__dots" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      {label}
    </span>
  );
}

export function CloseIcon({ size = 18 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );
}

export function ErrorBanner({ message, onClose }: { message: string | null; onClose: () => void }) {
  if (!message) return null;
  return (
    <div className="pb-inline-error" role="alert">
      <span>{message}</span>
      <button type="button" className="pb-icon-btn pb-btn--sm" onClick={onClose} aria-label="ปิดข้อความแจ้งเตือน">
        <CloseIcon size={14} />
      </button>
    </div>
  );
}
