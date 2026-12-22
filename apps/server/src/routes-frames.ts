import { signature } from './storage.js';
import { Router } from 'express';
import { createReadStream, statSync } from 'node:fs';
import { z } from 'zod';
import { requireLocalAdmin } from './auth.js';
import {
  createFrame,
  deleteFrame,
  frameFilePath,
  getFrame,
  listEnabledFrames,
  listFrames,
  updateFrame,
  type FrameDef
} from './frame-defs.js';
import { logger } from './logger.js';

const router = Router();

const frameCellSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  width: z.number().min(0.02).max(1),
  height: z.number().min(0.02).max(1)
}).refine(cell => cell.x + cell.width <= 1.001 && cell.y + cell.height <= 1.001, {
  message: 'กรอบรูปต้องไม่ล้นออกนอกแผ่น'
});

const cellsSchema = z.array(frameCellSchema).length(4);

const createSchema = z.object({
  name: z.string().trim().min(1).max(80),
  cells: cellsSchema,
  // Data-URL PNG from the client-side chroma key. Bounded so a hostile or
  // confused client cannot push an unbounded payload into the database flow.
  image: z.string().max(12_000_000).regex(/^data:image\/png;base64,[a-z0-9+/]+=*$/i, 'กรอบต้องเป็น PNG')
});

const patchSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  cells: cellsSchema.optional(),
  enabled: z.boolean().optional(),
  sort: z.number().int().min(0).max(9999).optional()
}).refine(patch => Object.keys(patch).length > 0, { message: 'Nothing to update' });

const toDto = (frame: FrameDef) => ({
  id: frame.id,
  name: frame.name,
  cells: frame.cells,
  enabled: frame.enabled,
  sort: frame.sort,
  createdAt: frame.createdAt,
  updatedAt: frame.updatedAt,
  fileUrl: `/api/frames/${frame.id}/file.png`
});

// Guests see only the enabled frames; the admin sees everything.
router.get('/public/frames', (_req, res) => {
  res.setHeader('cache-control', 'no-store')
    .json({ frames: listEnabledFrames().map(toDto) });
});

router.get('/admin/frames', requireLocalAdmin, (_req, res) => {
  res.setHeader('cache-control', 'no-store')
    .json({ frames: listFrames().map(toDto) });
});

router.post('/admin/frames', requireLocalAdmin, (req, res) => {
  const parsed = createSchema.parse(req.body);
  const base64 = parsed.image.slice(parsed.image.indexOf(',') + 1);
  const imagePng = Buffer.from(base64, 'base64');
  if (signature(imagePng)?.mime !== 'image/png' || imagePng.length < 32 || imagePng.length > 9 * 1024 * 1024) {
    res.status(400).json({ error: { code: 'BAD_FRAME_IMAGE', message: 'ไฟล์กรอบไม่ถูกต้องหรือใหญ่เกินไป' } });
    return;
  }
  const frame = createFrame({ name: parsed.name, cells: parsed.cells, imagePng });
  logger.info('Frame created', { id: frame.id, name: frame.name });
  res.status(201).json({ frame: toDto(frame) });
});

router.patch('/admin/frames/:id', requireLocalAdmin, (req, res) => {
  const id = String(req.params.id ?? '');
  const parsed = patchSchema.parse(req.body);
  const frame = updateFrame(id, parsed);
  if (!frame) {
    res.status(404).json({ error: { code: 'FRAME_NOT_FOUND', message: 'ไม่พบกรอบนี้' } });
    return;
  }
  res.json({ frame: toDto(frame) });
});

router.delete('/admin/frames/:id', requireLocalAdmin, (req, res) => {
  const id = String(req.params.id ?? '');
  if (!deleteFrame(id)) {
    res.status(404).json({ error: { code: 'FRAME_NOT_FOUND', message: 'ไม่พบกรอบนี้' } });
    return;
  }
  logger.info('Frame deleted', { id });
  res.json({ ok: true });
});

// The artwork itself, for both guests (rendered strip) and the admin studio
// preview. Open by design: a frame id is an unguessable UUID and the image is
// decorative, not private.
router.get('/frames/:id/file.png', (req, res) => {
  const frame = getFrame(String(req.params.id ?? ''));
  if (!frame) {
    res.status(404).json({ error: { code: 'FRAME_NOT_FOUND', message: 'ไม่พบกรอบนี้' } });
    return;
  }
  const path = frameFilePath(frame.id);
  try {
    statSync(path);
  } catch {
    res.status(404).json({ error: { code: 'FRAME_FILE_MISSING', message: 'ไฟล์กรอบนี้หายไปจากดิสก์' } });
    return;
  }
  res.setHeader('content-type', 'image/png')
    .setHeader('cache-control', 'public, max-age=300');
  createReadStream(path).pipe(res);
});

export default router;
