import archiver from 'archiver';
import { Router } from 'express';
import { z } from 'zod';
import { requireSession } from './auth.js';
import { config } from './config.js';
import { db, getBoothConfig } from './db.js';
import { sendSessionLinkEmail } from './email.js';
import { addPrintSseSubscriber, getPrintJobBySessionId, requestPrintJob } from './print-jobs.js';
import { limitEmail } from './rate-limit.js';
import { findSessionFile, getPublicSession } from './sessions.js';
import { assetExists, openAsset, resolveAssetPath } from './storage.js';
import { HttpError, now, safeEqual } from './util.js';

const router = Router();

const findSession = (token: string) => {
  const row = db.prepare('SELECT id,public_token FROM sessions WHERE public_token=? AND share_revoked_at IS NULL').get(token) as {id:string;public_token:string}|undefined;
  if (!row || !safeEqual(row.public_token, token)) {
    throw new HttpError(404, 'SHARE_NOT_FOUND', 'This shared session does not exist or sharing was revoked.');
  }
  return row.id;
};

router.get('/public/:token', (req, res) => {
  const sid = findSession(req.params.token);
  const session = getPublicSession(sid);
  res.setHeader('cache-control', 'no-store').json(session);
});

router.get('/public/:token/file/:fileId', async (req, res, next) => {
  try {
    const sid = findSession(req.params.token);
    const file = findSessionFile(sid, req.params.fileId);
    if (!file || !(await assetExists(file))) {
      throw new HttpError(404, 'FILE_NOT_PRESENT', 'This file is still syncing.');
    }
    // The booth's share page renders the photos as plain <img> tags, so counting
    // every GET of this route recorded each page view as a handful of "downloads"
    // and inflated the dashboard. Only an explicit save (download=1) or the ZIP
    // endpoint below counts as a download.
    if (req.query.download === '1') {
      db.prepare('INSERT INTO downloads (session_id,file_id,kind,created_at) VALUES (?,?,?,?)').run(sid, file.id, 'asset', now());
    }
    const cleanMime = (file.mime_type || '').split(';')[0]?.trim().toLowerCase() ?? '';
    const mimeExtension = cleanMime === 'image/png' ? 'png'
      : cleanMime === 'image/webp' ? 'webp'
        : cleanMime === 'image/heic' || cleanMime === 'image/heif' ? 'heic'
          : cleanMime === 'image/gif' ? 'gif'
            : cleanMime === 'video/webm' ? 'webm'
              : cleanMime === 'video/mp4' ? 'mp4'
                : cleanMime.startsWith('video/') ? (cleanMime.includes('mp4') ? 'mp4' : 'webm')
                  : 'jpg';
    const downloadName = file.type === 'final'
      ? `PhotoBooth-${sid}-strip.${mimeExtension}`
      : file.type === 'gif'
        ? (mimeExtension === 'webm' || mimeExtension === 'mp4' ? `PhotoBooth-${sid}-slideshow.${mimeExtension}` : `PhotoBooth-${sid}-animation.gif`)
        : file.type === 'video'
          ? (file.file_index === 1 ? `PhotoBooth-${sid}-slideshow.${mimeExtension}` : `PhotoBooth-${sid}-clip.${mimeExtension}`)
          : `PhotoBooth-${sid}-${Number.isFinite(file.file_index) ? file.file_index + 1 : file.id}.${mimeExtension}`;

    const filePath = resolveAssetPath(file);
    const dispositionType = req.query.download === '1' ? 'attachment' : 'inline';

    res.type(file.mime_type).set({
      'content-length': String(file.size),
      'cache-control': 'private,max-age=3600',
      'accept-ranges': 'bytes',
      'content-disposition': `${dispositionType}; filename=\"${downloadName}\"`
    });

    if (req.query.download === '1') {
      // `send` refuses any path with a dot-segment (e.g. DATA_DIR=".booth-data")
      // unless dotfiles are allowed, which 404'd every photo for such deployments.
      res.download(filePath, downloadName, { dotfiles: 'allow' }, (err) => {
        if (err && !res.headersSent) next(err);
      });
    } else {
      res.sendFile(filePath, {
        acceptRanges: true,
        cacheControl: true,
        maxAge: 3600000,
        dotfiles: 'allow',
        headers: {
          'Content-Type': file.mime_type,
          'Content-Disposition': `inline; filename=\"${downloadName}\"`
        }
      }, (err) => {
        if (err && !res.headersSent) next(err);
      });
    }
  } catch (error) {
    next(error);
  }
});

router.get('/public/:token/download-all', async (req, res, next) => {
  try {
    const sid = findSession(req.params.token);
    const session = getPublicSession(sid);
    const files = session.files.filter(f => ['original', 'final', 'preview', 'gif', 'video'].includes(f.type));
    if (!files.length) {
      throw new HttpError(404, 'NO_FILES', 'No files are ready to download.');
    }
    db.prepare('INSERT INTO downloads (session_id,kind,created_at) VALUES (?,?,?)').run(sid, 'all', now());
    res.attachment(`PhotoBooth-${sid}.zip`);
    const archive = archiver('zip', { zlib: { level: 6 } });
    archive.on('warning', error => {
      if (error.code !== 'ENOENT') next(error);
    });
    archive.on('error', next);
    archive.pipe(res);
    for (const file of files) {
      const row = findSessionFile(sid, file.id);
      if (!row || !(await assetExists(row))) continue;
      archive.append(await openAsset(row), { name: row.filename });
    }
    void archive.finalize();
  } catch (error) {
    next(error);
  }
});

/**
 * Email the share link. The address is optional: without it the operator's
 * configured recipient is used, so a guest can ask for delivery without ever
 * typing an email. The share page itself still works with no email at all.
 */
router.post('/public/:token/email', limitEmail, async (req, res, next) => {
  try {
    const token = String(req.params.token);
    const sid = findSession(token);
    const input = z.object({ email: z.string().trim().max(254).optional() }).safeParse(req.body ?? {});
    if (!input.success) {
      throw new HttpError(400, 'INVALID_EMAIL', 'อีเมลไม่ถูกต้อง');
    }
    const result = await sendSessionLinkEmail(token, { to: input.data.email, sessionId: sid });
    res.setHeader('cache-control', 'no-store').json({ ok: true, to: result.to });
  } catch (error) {
    next(error);
  }
});

// Print Queue: request a print for this session
router.post('/public/:token/print-request', (req, res, next) => {
  try {
    const boothConfig = getBoothConfig();
    if (boothConfig.printEnabled !== true) {
      throw new HttpError(403, 'PRINT_DISABLED', 'ระบบพิมพ์ภาพยังไม่เปิดให้บริการในขณะนี้');
    }
    const sid = findSession(req.params.token);
    const printJob = requestPrintJob(sid);
    const staffScanUrl = `${config.publicBaseUrl}/staff?scan=${printJob.id}`;
    res.setHeader('cache-control', 'no-store').json({
      printJob,
      staffScanUrl
    });
  } catch (error) {
    next(error);
  }
});

// Print Queue: check status
router.get('/public/:token/print-status', (req, res, next) => {
  try {
    const sid = findSession(req.params.token);
    const printJob = getPrintJobBySessionId(sid);
    const staffScanUrl = printJob ? `${config.publicBaseUrl}/staff?scan=${printJob.id}` : null;
    const boothConfig = getBoothConfig();
    res.setHeader('cache-control', 'no-store').json({
      printJob,
      staffScanUrl,
      printEnabled: boothConfig.printEnabled === true
    });
  } catch (error) {
    next(error);
  }
});

// Print Queue: Realtime Server-Sent Events stream
router.get('/public/:token/print-status/stream', (req, res, next) => {
  try {
    const sid = findSession(req.params.token);
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no'
    });

    const printJob = getPrintJobBySessionId(sid);
    res.write(`data: ${JSON.stringify(printJob)}\n\n`);

    addPrintSseSubscriber(sid, res);

    // Keep-alive heartbeat every 20 seconds
    const interval = setInterval(() => {
      try {
        res.write(': heartbeat\n\n');
      } catch {
        clearInterval(interval);
      }
    }, 20_000);

    req.on('close', () => {
      clearInterval(interval);
    });
  } catch (error) {
    next(error);
  }
});

router.delete('/session/:id/share', requireSession, (req, res) => {
  db.prepare('UPDATE sessions SET share_revoked_at=?,updated_at=? WHERE id=?').run(now(), now(), req.params.id);
  res.status(204).end();
});

router.get('/download/:token', (req, res) => res.redirect(302, `/p/${req.params.token}`));

export default router;
