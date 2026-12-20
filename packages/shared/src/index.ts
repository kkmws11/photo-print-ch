export type BoothState =
  | 'HOME' | 'SETUP' | 'SHOOTING' | 'REVIEW' | 'EDIT' | 'RESULT'
  | 'IDLE' | 'LAYOUT_SELECTION' | 'LIGHT_SELECTION' | 'COUNTDOWN_SELECTION'
  | 'CAMERA_READY' | 'COUNTDOWN' | 'CAPTURING' | 'PROCESSING' | 'PHOTO_REVIEW'
  | 'EDITING' | 'COMPOSING' | 'DOWNLOAD' | 'COMPLETED' | 'RESET';

export type SessionStatus = 'created' | 'capturing' | 'processing' | 'completed' | 'failed';
export type RemoteSyncStatus = 'local_only' | 'pending' | 'uploading' | 'syncing' | 'synced' | 'offline' | 'failed';
export type FileType = 'original' | 'final' | 'preview' | 'session' | 'gif' | 'video';

/**
 * Event ids end up in filesystem paths, so they are restricted to characters
 * that are safe in a directory name on every platform. The settings form and the
 * settings API both validate against this so an operator can never save an id
 * that makes uploads fail afterwards.
 */
export const EVENT_ID_PATTERN = /^[a-zA-Z0-9_-]{1,80}$/;
export const EVENT_ID_ERROR = 'รหัสงานต้องเป็นตัวอักษรภาษาอังกฤษ ตัวเลข ขีดกลาง (-) หรือขีดล่าง (_) เท่านั้น (ความยาว 1-80 ตัวอักษร)';
/** The booth stores at most this many countdown choices, and each is 7-30 seconds. */
export const MAX_COUNTDOWN_PRESETS = 8;
export interface LayoutCell { x: number; y: number; width: number; height: number; }
export interface LayoutDefinition {
  id: string; name: string; photoCount: number; orientation: 'portrait' | 'landscape';
  width: number; height: number; padding: number; gap: number; border: number;
  cells: LayoutCell[];
}
export interface CapturedPhoto {
  id: string; index: number; localUrl: string; fileId?: string; width: number; height: number;
}
export interface SessionFile {
  id: string; type: FileType; fileIndex: number; filename: string; mimeType: string;
  size: number; uploaded: boolean; createdAt: string;
}
export interface SessionDto {
  id: string; sessionToken: string; publicToken: string; eventId: string; status: SessionStatus; layoutId: string;
  layout?: LayoutDefinition;
  photoCount: number; countdown: number; backgroundColor: string; lightingColor: string;
  mirror: boolean; remoteSyncStatus: RemoteSyncStatus; files: SessionFile[];
  finalFileId: string | null;
  failureReason: string | null; createdAt: string; updatedAt: string; completedAt: string | null;
  publicUrl?: string;
  branding?: BoothBranding;
  /** Guest decoration document (stickers, …) written through PATCH editJson.
   *  Opaque to the server; the booth validates it before use. */
  editJson?: unknown;
}
export type PublicSessionDto = Omit<SessionDto, 'sessionToken' | 'publicToken' | 'publicUrl'>;
export interface BoothConfig {
  event: { id: string; name: string };
  camera: { resolution: string; mirror: boolean; defaultDeviceId: string };
  countdown: number[];
  qrDownload: boolean; sound: boolean; defaultLayout: string; defaultBackground: string; retentionHours: number;
  printEnabled?: boolean;
  /** When true (default), uploaded overlay frames appear in the guest editor. */
  framesEnabled?: boolean;
  /** Logos for the booth header. Up to MAX_BRANDING_LOGOS, stored as data URLs. */
  branding?: BoothBranding;
  /** Ad images for the idle /display screen, as /api/display-ads/<file> URLs. */
  displayAds?: string[];
  /** How long each idle /display ad stays on screen, in seconds. */
  displayAdInterval?: number;
}
export type PrintJobStatus = 'pending_scan' | 'queued' | 'printing' | 'completed' | 'cancelled';

/** The booth header shows at most this many logos. */
export const MAX_BRANDING_LOGOS = 3;
/** Max characters for the single-line brand text shown next to the logo. */
export const MAX_BRAND_TEXT = 40;

/** The idle /display screen cycles through at most this many ad images. */
export const MAX_DISPLAY_ADS = 6;
export const MIN_DISPLAY_AD_INTERVAL = 1;
export const MAX_DISPLAY_AD_INTERVAL = 120;
export const DEFAULT_DISPLAY_AD_INTERVAL = 6;

/** Clamped slide duration (seconds) for the idle /display ad slideshow. */
export const displayAdIntervalSeconds = (value?: number): number => {
  const seconds = typeof value === 'number' && Number.isFinite(value)
    ? Math.round(value)
    : DEFAULT_DISPLAY_AD_INTERVAL;
  return Math.min(MAX_DISPLAY_AD_INTERVAL, Math.max(MIN_DISPLAY_AD_INTERVAL, seconds));
};

/** Only files uploaded through the display-ad endpoint may be shown. */
export const DISPLAY_AD_URL_PATTERN = /^\/api\/display-ads\/[a-f0-9-]{36}\.(?:png|jpe?g|webp)$/i;

/** Sanitised, de-duplicated list of idle-screen ad URLs. */
export const displayAdUrls = (raw?: string[] | null): string[] => {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const value of raw) {
    if (typeof value !== 'string') continue;
    const url = value.trim();
    if (!DISPLAY_AD_URL_PATTERN.test(url) || seen.has(url)) continue;
    seen.add(url);
    out.push(url);
    if (out.length >= MAX_DISPLAY_ADS) break;
  }
  return out;
};

export interface BoothBranding {
  /** @deprecated Legacy single logo (pre-multi-logo). Normalised to `logoUrls` on read/save. */
  logoUrl?: string;
  logoUrls?: string[];
  /** Short single-line text shown next to (or instead of) the logo. */
  brandText?: string;
}

/** Trimmed, length-capped brand text, or '' when unset. Always read through here. */
export const brandingText = (branding?: BoothBranding | null): string =>
  (branding?.brandText ?? '').trim().slice(0, MAX_BRAND_TEXT);

/**
 * The logo list is always read through here: the legacy single `logoUrl` is
 * folded in, duplicates are dropped and the result is capped at
 * MAX_BRANDING_LOGOS. Existing settings written before multi-logo keep working
 * without a migration.
 */
export const brandingLogoUrls = (branding?: BoothBranding | null): string[] => {
  const raw = branding?.logoUrls?.length ? branding.logoUrls : branding?.logoUrl ? [branding.logoUrl] : [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const value of raw) {
    if (typeof value !== 'string') continue;
    const url = value.trim();
    if (!url || seen.has(url)) continue;
    seen.add(url);
    out.push(url);
    if (out.length >= MAX_BRANDING_LOGOS) break;
  }
  return out;
};

export interface PrintJobDto {
  id: string;
  sessionId: string;
  publicToken?: string;
  fileId: string | null;
  queueNumber: number;
  status: PrintJobStatus;
  notes?: string | null;
  createdAt: string;
  scannedAt: string | null;
  completedAt: string | null;
  imageUrl?: string;
  queueAhead?: number;
}

