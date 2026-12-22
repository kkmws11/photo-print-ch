import type { NextFunction, Request, Response } from 'express';
import { config } from './config.js';
import { db } from './db.js';
import { authFailures, clearAuthFailures, noteAuthFailure } from './rate-limit.js';
import { HttpError, safeEqual } from './util.js';

const MAX_KEY_FAILURES = 10;

const bearer = (req: Request) => req.header('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
const bearerToken = (req: Request) => {
  const value = bearer(req);
  if (!value) return null;
  return value.startsWith('v1.') ? value : `v1.${value}`;
};
const clientKey = (req: Request) => req.ip ?? req.socket.remoteAddress ?? 'unknown';

export const requireLocalAdmin = (req: Request, _res: Response, next: NextFunction) => {
  const source = clientKey(req);
  // An empty `x-local-admin-key:` header used to shadow a perfectly good Bearer
  // token, because '' is not null and the fallback never ran.
  const supplied = req.header('x-local-admin-key')?.trim() || bearerToken(req);
  const key = supplied?.startsWith('v1.') ? supplied : supplied ? `v1.${supplied}` : null;
  if (!key || !safeEqual(key, `v1.${config.LOCAL_ADMIN_KEY}`)) {
    if (authFailures(source) >= MAX_KEY_FAILURES) {
      next(new HttpError(429, 'TOO_MANY_ATTEMPTS', 'Too many failed attempts. Please wait a few minutes and try again.'));
      return;
    }
    noteAuthFailure(source);
    next(new HttpError(401, 'LOCAL_ADMIN_REQUIRED', 'Operator key is missing or invalid.'));
    return;
  }
  clearAuthFailures(source);
  next();
};

export const requireLocalBrowser = (req: Request, _res: Response, next: NextFunction) => {
  const origin = req.header('origin');
  // "No Origin header" used to be treated as trusted, which let any script on
  // the LAN write the booth status. Absence of evidence is not evidence.
  if (!origin) {
    next(new HttpError(403, 'ORIGIN_REQUIRED', 'Origin header is required for booth requests.'));
    return;
  }
  try {
    const requestHost = req.header('host');
    const configuredHost = new URL(config.publicShareUrl).host;
    const originUrl = new URL(origin);
    const allowed = config.BOOTH_ALLOWED_HOSTS.split(',').map(host => host.trim().toLowerCase()).filter(Boolean);
    const explicitlyAllowed = allowed.some(host => host === originUrl.hostname || (host.startsWith('.') && (originUrl.hostname === host.slice(1) || originUrl.hostname.endsWith(host))));
    if (originUrl.host !== requestHost && originUrl.host !== configuredHost && !explicitlyAllowed) {
      next(new HttpError(403, 'ORIGIN_NOT_ALLOWED', 'Cross-origin booth requests are not allowed.'));
      return;
    }
  } catch {
    next(new HttpError(403, 'ORIGIN_NOT_ALLOWED', 'Request origin is invalid.'));
    return;
  }
  next();
};

export const requireSession = (req: Request, _res: Response, next: NextFunction) => {
  const id = req.params.id;
  // The token is only accepted from the header. It used to be readable from
  // `?token=`, which pushed a full-access credential into access logs, browser
  // history and the Referer of every outbound request.
  const token = req.header('x-session-token') ?? '';
  const row = db.prepare('SELECT session_token FROM sessions WHERE id = ?').get(id) as { session_token: string } | undefined;
  if (!row?.session_token || !token || !safeEqual(row.session_token, token)) {
    next(new HttpError(401, 'SESSION_AUTH_REQUIRED', 'Session access is missing or invalid.'));
    return;
  }
  next();
};
