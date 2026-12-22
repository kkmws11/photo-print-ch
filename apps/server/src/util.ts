import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { ZodError } from 'zod';
import type { NextFunction, Request, Response } from 'express';

export const now = () => new Date().toISOString();
export const id = (prefix: string) => `${prefix}_${randomUUID().replaceAll('-', '')}`;
export const publicToken = () => randomBytes(32).toString('base64url');
export const accessToken = () => randomBytes(32).toString('base64url');
export const sessionId = (date = new Date()) => {
  const stamp = date.toISOString().slice(0, 10).replaceAll('-', '');
  return `PB-${stamp}-${randomBytes(4).toString('hex').toUpperCase()}`;
};
export const sha256 = (value: Buffer | string) => createHash('sha256').update(value).digest('hex');
export const safeEqual = (a: string, b: string) => {
  const left = Buffer.from(a); const right = Buffer.from(b);
  if (left.length !== right.length || left.length === 0) return false;
  return timingSafeEqual(left, right);
};
export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
export const notFound = (req: Request, _res: Response, next: NextFunction) => next(new HttpError(404, 'NOT_FOUND', 'The requested resource was not found.'));
export const errorHandler = (error: unknown, req: Request, res: Response, next: NextFunction) => {
  const requestId = req.header('x-request-id') ?? randomUUID();
  // Some failure paths (a broken ZIP stream, a sendFile that dies halfway)
  // already put bytes on the wire. Writing an error body onto that response
  // is impossible, so hand over to Express's default handler, which destroys
  // the connection instead of crashing inside this middleware.
  if (res.headersSent) {
    next(error);
    return;
  }
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: { code: error.code, message: error.message, requestId } });
    return;
  }
  const bodyError = error as { type?: string } | null;
  if (bodyError?.type === 'entity.parse.failed' || bodyError?.type === 'entity.too.large') {
    const tooLarge = bodyError.type === 'entity.too.large';
    res.status(tooLarge ? 413 : 400).json({ error: { code: tooLarge ? 'PAYLOAD_TOO_LARGE' : 'INVALID_JSON', message: tooLarge ? 'The request body is too large.' : 'Invalid JSON request body.', requestId } });
    return;
  }
  if (error instanceof ZodError) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'The request contains invalid data.', requestId } });
    return;
  }
  console.error(JSON.stringify({ level: 'error', event: 'UnhandledError', requestId, error: error instanceof Error ? error.message : String(error) }));
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.', requestId } });
};
