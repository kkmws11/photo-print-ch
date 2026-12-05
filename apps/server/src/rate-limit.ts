import type { NextFunction, Request, Response } from 'express';
import { HttpError } from './util.js';

type Bucket = { count: number; resetAt: number };

/**
 * The booth always runs on a single machine, so an in-memory fixed-window
 * counter is enough - there is no shared store to coordinate with. Entries are
 * swept on every call so the map cannot grow without bound.
 *
 * `trust proxy` is enabled on the app, so `req.ip` already reflects
 * X-Forwarded-For when the booth sits behind a reverse proxy. Without that the
 * whole venue would share one bucket and block itself.
 */
const clientKey = (req: Request) => req.ip ?? req.socket.remoteAddress ?? 'unknown';

export const rateLimit = (windowMs: number, max: number) => {
  // Each limiter owns its buckets. Sharing one map across limiters charged a
  // guest's upload burst against the session-start budget (and vice versa).
  const buckets = new Map<string, Bucket>();
  const sweep = (now: number) => {
    for (const [key, bucket] of buckets) if (bucket.resetAt <= now) buckets.delete(key);
  };
  return (req: Request, _res: Response, next: NextFunction) => {
    const now = Date.now();
    sweep(now);
    const key = clientKey(req);
    const bucket = buckets.get(key);
    if (!bucket) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    bucket.count += 1;
    if (bucket.count > max) {
      next(new HttpError(429, 'RATE_LIMITED', 'Too many requests. Please wait a moment and try again.'));
      return;
    }
    next();
  };
};

/** Guest traffic: starting a session, uploading photos, finishing. */
export const limitSessionStart = rateLimit(60_000, 30);
export const limitUpload = rateLimit(10_000, 20);
/** Public email endpoint: a small budget stops one guest draining the Resend quota. */
export const limitEmail = rateLimit(60_000, 5);

const failures = new Map<string, { count: number; resetAt: number }>();
/**
 * Counts *rejected* attempts only, so a legitimate operator is never locked out
 * by their own polling while guessing the key still becomes expensive.
 */
export const noteAuthFailure = (key: string, windowMs = 300_000) => {
  const now = Date.now();
  for (const [id, entry] of failures) if (entry.resetAt <= now) failures.delete(id);
  const entry = failures.get(key) ?? { count: 0, resetAt: now + windowMs };
  entry.count += 1;
  failures.set(key, entry);
  return entry.count;
};
export const authFailures = (key: string) => {
  const entry = failures.get(key);
  if (!entry || entry.resetAt <= Date.now()) return 0;
  return entry.count;
};
export const clearAuthFailures = (key: string) => {
  failures.delete(key);
};
