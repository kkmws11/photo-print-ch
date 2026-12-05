import { useMemo, type ReactNode } from 'react';
import { useBoothStore } from '../booth/store';
import { brandingLogoUrls, brandingText } from '@photo-booth/shared';

export const Brand = ({ compact = false }: { compact?: boolean }) => {
  const branding = useBoothStore(state => state.config?.branding);
  const logos = useMemo(() => brandingLogoUrls(branding), [branding]);
  const brandText = useMemo(() => brandingText(branding), [branding]);

  if (logos.length > 0) {
    return (
      <div
        className={`brand pb-brand pb-brand--logos${logos.length > 1 ? ' pb-brand--multi' : ''}${compact ? ' brand-compact' : ''}`}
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
      <div className={`brand pb-brand ${compact ? 'brand-compact' : ''}`} aria-label={brandText}>
        <span className="pb-brand__tag">{brandText}</span>
      </div>
    );
  }

  return (
    <div className={`brand pb-brand ${compact ? 'brand-compact' : ''}`} aria-label="PHOTO BOOTH">
      <span className="pb-brand__mark" aria-hidden="true">
        <svg viewBox="0 0 24 24" width={compact ? 17 : 19} height={compact ? 17 : 19} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 8.5h2.2l1.3-2h8.9l1.4 2H20a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9.5a1 1 0 0 1 1-1Z" />
          <circle cx="12" cy="13.4" r="3.4" />
        </svg>
      </span>
      <span className="pb-brand__text">
        <span className="brand-wordmark"><strong>PHOTO BOOTH</strong></span>
      </span>
    </div>
  );
};

export const ProgramCredit = ({ note }: { note?: ReactNode }) => (
  note ? <p className="pb-credit">{note}</p> : null
);
