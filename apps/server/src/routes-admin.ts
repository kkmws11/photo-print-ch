import { constants } from 'node:fs';
import { access, statfs, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { Router } from 'express';
import { z } from 'zod';
import { requireLocalAdmin, requireLocalBrowser } from './auth.js';
import { DISPLAY_AD_URL_PATTERN, EVENT_ID_ERROR, EVENT_ID_PATTERN, MAX_COUNTDOWN_PRESETS, MAX_BRANDING_LOGOS, MAX_BRAND_TEXT, MAX_DISPLAY_ADS, MAX_DISPLAY_AD_INTERVAL, MIN_DISPLAY_AD_INTERVAL, brandingLogoUrls, brandingText, displayAdUrls } from '@photo-booth/shared';
import { config } from './config.js';
import { db, getBoothConfig } from './db.js';
import { logger } from './logger.js';
import { deletePrintJob, getPrintQueue, scanPrintJob, updatePrintJobStatus } from './print-jobs.js';
import { now } from './util.js';

const router=Router();
const settingsSchema = z.object({
  event: z.object({ id: z.string().min(1).max(80).regex(EVENT_ID_PATTERN, EVENT_ID_ERROR), name: z.string().min(1).max(120) }),
  camera: z.object({ resolution: z.enum(['1280x720', '1920x1080', '2560x1440', '3840x2160']), mirror: z.boolean(), defaultDeviceId: z.string().max(300) }),
  countdown: z.array(z.number().int().min(7).max(30)).min(1).max(MAX_COUNTDOWN_PRESETS),
  qrDownload: z.boolean(),
  sound: z.boolean(),
  defaultLayout: z.string().max(80),
  defaultBackground: z.string().regex(/^#[0-9a-f]{6}$/i),
  retentionHours: z.number().int().min(1).max(8760),
  printEnabled: z.boolean().default(false).optional(),
  framesEnabled: z.boolean().default(true).optional(),
  branding: z.object({
    logoUrl: z.union([
      z.literal(''),
      z.string().max(180_000).regex(/^data:image\/(?:png|webp|jpeg);base64,[a-z0-9+/]+=*$/i, 'โลโก้ต้องเป็นรูปภาพ PNG, WebP หรือ JPEG')
    ]).optional(),
    logoUrls: z.array(
      z.string().max(180_000).regex(/^data:image\/(?:png|webp|jpeg);base64,[a-z0-9+/]+=*$/i, 'โลโก้ต้องเป็นรูปภาพ PNG, WebP หรือ JPEG')
    ).max(MAX_BRANDING_LOGOS, 'ใส่โลโก้ได้สูงสุด 3 รูป').optional(),
    brandText: z.string().trim().max(MAX_BRAND_TEXT, 'ข้อความข้างโลโก้ยาวเกิน 40 ตัวอักษร').optional()
  }).optional(),
  displayAds: z.array(
    z.string().regex(DISPLAY_AD_URL_PATTERN, 'รูปโฆษณาไม่ถูกต้อง')
  ).max(MAX_DISPLAY_ADS, `ใส่รูปโฆษณาได้สูงสุด ${MAX_DISPLAY_ADS} รูป`).optional(),
  displayAdInterval: z.number().int().min(MIN_DISPLAY_AD_INTERVAL).max(MAX_DISPLAY_AD_INTERVAL).optional()
});
/**
 * Settings the booth no longer has. A booth set up before the sticker tool was
 * removed still carries the old key in its settings table, and the upsert in
 * the save handler only ever adds keys - so the stale row is dropped here
 * instead of lingering as a flag for a feature that is gone.
 */
const obsoleteSettingKeys=['stickers','frames','emailEnabled','emailTo','emailFrom'];
async function directorySize(path:string):Promise<number>{let total=0;for(const entry of await readdir(path,{withFileTypes:true}).catch(()=>[])){const child=join(path,entry.name);if(entry.isDirectory())total+=await directorySize(child);else if(entry.isFile())total+=await stat(child).then(info=>info.size).catch(()=>0);}return total;}
/**
 * Walking the whole session tree on every dashboard poll is I/O that grows with
 * the number of photos. Thirty seconds of staleness is invisible on a capacity
 * bar and stops the number from flickering on every refresh.
 */
let storageCache:{bytes:number;at:number}|null=null;
const storageCapacity=async()=>{try{await access(config.storageRoot,constants.R_OK|constants.W_OK);const info=await statfs(config.storageRoot);return {capacityBytes:info.blocks*info.bsize,available:info.bavail>0};}catch{return {capacityBytes:0,available:false};}};
const storageBytes=async()=>{if(storageCache&&Date.now()-storageCache.at<30_000)return storageCache.bytes;const bytes=await directorySize(config.storageRoot);storageCache={bytes,at:Date.now()};return bytes;};
router.get('/config',(_req,res)=>{res.setHeader('cache-control','no-store').json(getBoothConfig());});
/** Photos actually captured on disk, rather than the count a session was planned for. */
const photoCounts=(since:string)=>db.prepare(`SELECT
  SUM(CASE WHEN type='original' THEN 1 ELSE 0 END) originals,
  SUM(CASE WHEN type='final' THEN 1 ELSE 0 END) finals
  FROM files WHERE created_at>=?`).get(since) as Record<string,number|null>;
/**
 * `created_at` is stored in UTC while `date('now')` is local, so comparing the
 * two directly put sessions shot in the evening of the previous day into
 * "today" (a 7 hour error in Thailand). Converting local midnight back into a
 * UTC timestamp puts both sides of the comparison on the same clock.
 */
const localDayStartUtc=()=>{
  // Local midnight expressed as an instant, then serialised to the same UTC
  // format `sessions.created_at` uses. The previous version shifted the clock
  // by the timezone offset and then read it back with *local* getters, which
  // double-applied the offset and put the boundary one day in the future for
  // the whole Thai evening.
  const clock=new Date();
  return new Date(clock.getFullYear(),clock.getMonth(),clock.getDate()).toISOString();
};
type Counters={sessions:number;completed:number;failed:number;originals:number;finals:number;downloads:number};
const readCounters=()=>db.prepare('SELECT sessions,completed,failed,originals,finals,downloads FROM stats_counters WHERE id=1').get() as Counters|undefined;
/**
 * Lifetime totals live in their own table and only ever ratchet upwards.
 * Deriving them from live rows made "all time" shrink every time the retention
 * policy purged old photos, which reads as data loss even though nothing was.
 */
const syncLifetimeCounters=()=>{const live=db.prepare(`SELECT
    (SELECT COUNT(*) FROM sessions) sessions,
    (SELECT COUNT(*) FROM sessions WHERE status='completed') completed,
    (SELECT COUNT(*) FROM sessions WHERE status='failed') failed,
    (SELECT COUNT(*) FROM files WHERE type='original') originals,
    (SELECT COUNT(*) FROM files WHERE type='final') finals,
    (SELECT COUNT(*) FROM downloads) downloads`).get() as Counters;
  db.prepare(`INSERT INTO stats_counters (id,sessions,completed,failed,originals,finals,downloads,updated_at)
    VALUES (1,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET
      sessions=MAX(stats_counters.sessions,excluded.sessions),
      completed=MAX(stats_counters.completed,excluded.completed),
      failed=MAX(stats_counters.failed,excluded.failed),
      originals=MAX(stats_counters.originals,excluded.originals),
      finals=MAX(stats_counters.finals,excluded.finals),
      downloads=MAX(stats_counters.downloads,excluded.downloads),
      updated_at=excluded.updated_at`).run(live.sessions,live.completed,live.failed,live.originals,live.finals,live.downloads,now());
  return readCounters();
};
router.get('/stats',requireLocalAdmin,async(_req,res)=>{
  const baseline=(db.prepare('SELECT reset_at FROM stats_baseline WHERE id=1').get() as {reset_at:string}|undefined)?.reset_at??'1970-01-01T00:00:00.000Z';
  const totals=(since:string)=>db.prepare(`SELECT COUNT(*) sessions,
    SUM(CASE WHEN status='completed' THEN 1 ELSE 0 END) completed,
    SUM(CASE WHEN status='failed' THEN 1 ELSE 0 END) failed
    FROM sessions WHERE created_at>=?`).get(since) as Record<string,number|null>;
  const all=totals(baseline);
  const dayStart=localDayStartUtc();
  const today=db.prepare(`SELECT COUNT(*) sessions,SUM(CASE WHEN status='completed' THEN 1 ELSE 0 END) completed FROM sessions WHERE created_at>=?`).get(dayStart) as Record<string,number|null>;
  const since=photoCounts(baseline);
  const sinceToday=photoCounts(dayStart);
  const lifetime=totals('1970-01-01T00:00:00.000Z');
  const downloads=db.prepare('SELECT COUNT(*) count FROM downloads WHERE created_at>=?').get(baseline) as {count:number};
  const booth=db.prepare('SELECT * FROM booth_status WHERE id=1').get() as Record<string,string>;
  const storage=await storageBytes();
  const counters=syncLifetimeCounters();
  res.setHeader('cache-control','no-store').json({
    resetAt:baseline,
    today:{sessions:today.sessions??0,photos:sinceToday.originals??0,completed:today.completed??0},
    total:{sessions:all.sessions??0,photos:since.originals??0,completed:all.completed??0,failed:all.failed??0,finals:since.finals??0},
    allTime:{sessions:counters?.sessions??lifetime.sessions??0,photos:counters?.originals??0,completed:counters?.completed??lifetime.completed??0,failed:counters?.failed??lifetime.failed??0,finals:counters?.finals??0},
    downloads:Math.max(downloads.count,counters?.downloads??0),storage:{usedBytes:storage,capacityBytes:(await storageCapacity()).capacityBytes},uploadQueue:0,booth});
});
// Resets the counters only. Sessions, photos and downloads are left untouched so
// a reset can never destroy a guest's pictures.
router.post('/stats/reset',requireLocalAdmin,(_req,res)=>{const stamp=now();db.prepare('INSERT INTO stats_baseline (id,reset_at) VALUES (1,?) ON CONFLICT(id) DO UPDATE SET reset_at=excluded.reset_at').run(stamp);logger.info('Statistics reset',{resetAt:stamp});res.json({resetAt:stamp});});
router.get('/sessions',requireLocalAdmin,(req,res)=>{const limit=Math.min(200,Math.max(1,Number(req.query.limit)||50));const rows=db.prepare('SELECT id,status,layout_id,photo_count,created_at,completed_at,remote_sync_status FROM sessions ORDER BY created_at DESC LIMIT ?').all(limit) as Array<{id:string;status:string;layout_id:string;photo_count:number;created_at:string;completed_at:string|null;remote_sync_status:string}>;res.json(rows.map(row=>({id:row.id,status:row.status,layoutId:row.layout_id,photoCount:row.photo_count,createdAt:row.created_at,completedAt:row.completed_at,remoteSyncStatus:row.remote_sync_status})));});
router.get('/settings',requireLocalAdmin,(_req,res)=>{res.json(getBoothConfig());});
router.put('/settings',requireLocalAdmin,(req,res)=>{const parsed=settingsSchema.parse(req.body);const brandingInput=parsed.branding!==undefined?{...(brandingText(parsed.branding)?{brandText:brandingText(parsed.branding)}:{}),logoUrls:brandingLogoUrls(parsed.branding)}:undefined;const displayAdsInput=parsed.displayAds!==undefined?displayAdUrls(parsed.displayAds):undefined;const input={...parsed,...(parsed.branding!==undefined?{branding:brandingInput}:{}),...(displayAdsInput!==undefined?{displayAds:displayAdsInput}:{})},stamp=now(),replace=db.transaction(()=>{const put=db.prepare('INSERT INTO settings (key,value_json,updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,updated_at=excluded.updated_at');for(const [key,value] of Object.entries(input))put.run(key,JSON.stringify(value),stamp);const drop=db.prepare('DELETE FROM settings WHERE key=?');for(const key of obsoleteSettingKeys)drop.run(key);db.prepare('INSERT OR IGNORE INTO events (id,name,settings_json,created_at) VALUES (?,?,?,?)').run(input.event.id,input.event.name,JSON.stringify(input),stamp);db.prepare('UPDATE events SET name=?,settings_json=? WHERE id=?').run(input.event.name,JSON.stringify(input),input.event.id);});replace();logger.info('Settings updated',{eventId:input.event.id});res.json(input);});

router.post('/booth/heartbeat',requireLocalBrowser,(req,res)=>{const input=z.object({cameraStatus:z.enum(['ready','loading','error','denied','disconnected','unknown']),boothStatus:z.enum(['ready','offline','session'])}).parse(req.body);db.prepare('UPDATE booth_status SET camera_status=?,booth_status=?,last_heartbeat_at=?,updated_at=? WHERE id=1').run(input.cameraStatus,input.boothStatus,now(),now());res.status(204).end();});
router.get('/storage',requireLocalAdmin,async(_req,res)=>{const usedBytes=await storageBytes(),capacity=await storageCapacity();res.json({driver:'filesystem',usedBytes,...capacity,storage:{online:capacity.available,driver:'filesystem',path:config.storageRoot}});});
router.get('/operator/health',requireLocalAdmin,async(_req,res)=>{const storageAvailable=(await storageCapacity()).available;res.setHeader('cache-control','no-store').json({status:storageAvailable?'ok':'degraded',service:'photo-booth',mode:'local',storageDriver:'filesystem',time:now(),storageAvailable,storage:{online:storageAvailable,driver:'filesystem',path:config.storageRoot},remote:{online:false,configured:false,detail:'Local storage only'}});});
router.get('/staff/print-queue', requireLocalAdmin, (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  const result = getPrintQueue(status);
  const boothConfig = getBoothConfig();
  res.setHeader('cache-control', 'no-store').json({
    ...result,
    printEnabled: boothConfig.printEnabled === true
  });
});

router.post('/staff/toggle-print', requireLocalAdmin, (req, res, next) => {
  try {
    const enabled = z.boolean().parse(req.body.enabled);
    const stamp = now();
    db.prepare(`
      INSERT INTO settings (key, value_json, updated_at)
      VALUES ('printEnabled', ?, ?)
      ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json, updated_at=excluded.updated_at
    `).run(JSON.stringify(enabled), stamp);
    logger.info('Print system toggled', { enabled });
    res.json({ printEnabled: enabled });
  } catch (error) {
    next(error);
  }
});

router.post('/staff/print-queue/:id/scan', requireLocalAdmin, (req, res, next) => {
  try {
    const job = scanPrintJob(String(req.params.id));
    res.json(job);
  } catch (error) {
    next(error);
  }
});

router.post('/staff/print-queue/:id/status', requireLocalAdmin, (req, res, next) => {
  try {
    const status = z.enum(['pending_scan', 'queued', 'printing', 'completed', 'cancelled']).parse(req.body.status);
    const job = updatePrintJobStatus(String(req.params.id), status);
    res.json(job);
  } catch (error) {
    next(error);
  }
});

router.post('/staff/print-queue/:id/complete', requireLocalAdmin, (req, res, next) => {
  try {
    const job = updatePrintJobStatus(String(req.params.id), 'completed');
    res.json(job);
  } catch (error) {
    next(error);
  }
});

router.delete('/staff/print-queue/:id', requireLocalAdmin, (req, res, next) => {
  try {
    const ok = deletePrintJob(String(req.params.id));
    res.status(ok ? 204 : 404).end();
  } catch (error) {
    next(error);
  }
});

export default router;

