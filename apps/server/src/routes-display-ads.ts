import { signature } from './storage.js';
import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { requireLocalAdmin } from './auth.js';
import { config } from './config.js';
import { logger } from './logger.js';

/**
 * Ad images shown on the idle /display screen.
 *
 * Artwork lives on disk under DATA_DIR/display-ads/<uuid>.<ext> so large TV
 * images never bloat the settings JSON or the /api/config response. The booth
 * config only stores the public `/api/display-ads/<file>` URLs.
 */

const router = Router();

const FILE_PATTERN = /^[a-f0-9-]{36}\.(png|jpe?g|webp)$/i;

const uploadSchema = z.object({
  image: z.string().max(12_000_000).regex(/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/]+=*$/i, 'รูปโฆษณาต้องเป็น PNG, WebP หรือ JPEG')
});

const adsDir = () => {
  const dir = join(config.dataDir, 'display-ads');
  mkdirSync(dir, { recursive: true });
  return dir;
};

const contentTypeFor = (file: string) => {
  const ext = file.slice(file.lastIndexOf('.') + 1).toLowerCase();
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  return 'image/jpeg';
};

router.post('/admin/display-ads', requireLocalAdmin, (req, res) => {
  const parsed = uploadSchema.parse(req.body);
  const match = /^data:image\/(png|jpeg|webp);base64,/i.exec(parsed.image);
  if (!match) {
    res.status(400).json({ error: { code: 'BAD_DISPLAY_AD_IMAGE', message: 'รูปโฆษณาไม่ถูกต้อง' } });
    return;
  }
  const mime = (match[1] ?? 'jpeg').toLowerCase();
  const ext = mime === 'png' ? 'png' : mime === 'webp' ? 'webp' : 'jpg';
  const bytes = Buffer.from(parsed.image.slice(parsed.image.indexOf(',') + 1), 'base64');
  if (signature(bytes)?.mime !== `image/${mime}` || bytes.length < 32 || bytes.length > 9 * 1024 * 1024) {
    res.status(400).json({ error: { code: 'BAD_DISPLAY_AD_IMAGE', message: 'ไฟล์รูปโฆษณาไม่ถูกต้องหรือใหญ่เกินไป' } });
    return;
  }
  const file = `${randomUUID()}.${ext}`;
  writeFileSync(join(adsDir(), file), bytes);
  logger.info('Display ad uploaded', { file, bytes: bytes.length });
  res.status(201).json({ url: `/api/display-ads/${file}` });
});

router.delete('/admin/display-ads/:file', requireLocalAdmin, (req, res) => {
  const file = String(req.params.file ?? '');
  if (!FILE_PATTERN.test(file)) {
    res.status(400).json({ error: { code: 'BAD_DISPLAY_AD_FILE', message: 'ชื่อไฟล์รูปโฆษณาไม่ถูกต้อง' } });
    return;
  }
  const path = join(adsDir(), file);
  if (!existsSync(path)) {
    res.status(404).json({ error: { code: 'DISPLAY_AD_NOT_FOUND', message: 'ไม่พบรูปโฆษณานี้' } });
    return;
  }
  try { unlinkSync(path); } catch { /* already gone */ }
  logger.info('Display ad deleted', { file });
  res.json({ ok: true });
});

// The artwork itself, open by design: it is decorative and shown on the public
// display screen, and the UUID filename is unguessable.
router.get('/display-ads/:file', (req, res) => {
  const file = String(req.params.file ?? '');
  if (!FILE_PATTERN.test(file)) {
    res.status(404).json({ error: { code: 'DISPLAY_AD_NOT_FOUND', message: 'ไม่พบรูปโฆษณานี้' } });
    return;
  }
  const path = join(adsDir(), file);
  if (!existsSync(path)) {
    res.status(404).json({ error: { code: 'DISPLAY_AD_NOT_FOUND', message: 'ไม่พบรูปโฆษณานี้' } });
    return;
  }
  res.setHeader('content-type', contentTypeFor(file))
    .setHeader('cache-control', 'public, max-age=31536000, immutable');
  createReadStream(path).pipe(res);
});

export default router;
