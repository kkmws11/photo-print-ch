import { statfsSync } from 'node:fs';
import { Router } from 'express';
import { pipeline } from 'node:stream/promises';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { requireSession } from './auth.js';
import { config } from './config.js';
import { db, getBoothConfig } from './db.js';
import { logger } from './logger.js';
import { limitSessionStart, limitUpload } from './rate-limit.js';
import { addFile, createSession, findFile, getSession as readSession, markSessionCompleted, setFinal, touchSession } from './sessions.js';
import { assetExists, makeFileId, makeFilename, openAsset, receiveValidatedAsset, removeAsset, validateEventId } from './storage.js';
import { HttpError } from './util.js';

const router=Router();
const sessionOperations = new Map<string, Promise<void>>();
function serializeSession(handler: (req: Request, res: Response) => unknown) {
  return async (req: Request, res: Response) => {
    const sid = String(req.params.id);
    const previous = sessionOperations.get(sid) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>(resolve => { release = resolve; });
    sessionOperations.set(sid, current);
    await previous;
    try { await handler(req, res); }
    finally {
      release();
      if (sessionOperations.get(sid) === current) sessionOperations.delete(sid);
    }
  };
}
const createSchema=z.object({layoutId:z.string().min(1).max(80),layout:z.object({id:z.string(),photoCount:z.number().int().min(1).max(8),orientation:z.enum(['portrait','landscape'])}).passthrough(),photoCount:z.number().int().min(1).max(8),countdown:z.number().int().min(7).max(30),backgroundColor:z.string().regex(/^#[0-9a-f]{6}$/i),lightingColor:z.string().regex(/^#[0-9a-f]{6}$/i),mirror:z.boolean()});
const patchSchema=z.object({status:z.enum(['created','capturing','processing']).optional(),layoutId:z.string().min(1).max(80).optional(),layout:createSchema.shape.layout.optional(),photoCount:z.number().int().min(1).max(8).optional(),countdown:z.number().int().min(7).max(30).optional(),backgroundColor:z.string().regex(/^#[0-9a-f]{6}$/i).optional(),lightingColor:z.string().regex(/^#[0-9a-f]{6}$/i).optional(),mirror:z.boolean().optional(),editJson:z.record(z.string(),z.unknown()).optional()});
const fileTypes=['original','final','preview','gif','video'] as const;
/**
 * Share links are always built from PUBLIC_BASE_URL. Deriving them from the
 * Host header let anyone on the LAN rewrite `publicUrl` to a domain they
 * control with a single forged header.
 */
const requestPublicShareUrl=()=>config.publicShareUrl;
const sessionForRequest=(_req:Request,sid:string)=>readSession(sid,requestPublicShareUrl());
router.post('/session',limitSessionStart,(req,res)=>{const input=createSchema.parse(req.body);const eventId=getBoothConfig().event.id;validateEventId(eventId);if(statfsSync(config.dataDir).bavail<=0)throw new HttpError(507,'STORAGE_FULL','The booth storage is full.');const today=(db.prepare("SELECT COUNT(*) AS count FROM sessions WHERE date(created_at,'localtime')=date('now','localtime')").get() as {count:number}).count;if(today>=1000)throw new HttpError(429,'DAILY_LIMIT','The booth has reached its daily session limit.');res.status(201).json(createSession(input,requestPublicShareUrl()));});
router.get('/session/:id',requireSession,(req,res)=>res.json(sessionForRequest(req,String(req.params.id))));
router.patch('/session/:id',requireSession,serializeSession((req,res)=>{
  const sid=String(req.params.id),session=sessionForRequest(req,sid);
  if(session.status==='completed')throw new HttpError(409,'SESSION_LOCKED','Completed session cannot be changed.');
  const input=patchSchema.parse(req.body);if(input.editJson&&JSON.stringify(input.editJson).length>100_000)throw new HttpError(413,'EDIT_TOO_LARGE','The edit is too large to save.');
  touchSession(sid,input);res.json(sessionForRequest(req,sid));
}));
router.post('/session/:id/files/:type/:index',requireSession,limitUpload,serializeSession(async(req,res)=>{
  const type=req.params.type as (typeof fileTypes)[number],index=Number(req.params.index);if(!fileTypes.includes(type))throw new HttpError(400,'INVALID_FILE_TYPE','Asset type is invalid.');if(!Number.isInteger(index)||index<0||index>7)throw new HttpError(400,'INVALID_FILE_INDEX','Asset index is invalid.');
  const session=sessionForRequest(req,String(req.params.id));
  // Video/GIF are encoded from live frames and may only be ready seconds after
  // the guest tapped through to the result screen. They never feed the print
  // pipeline, so attaching them late (even to a completed session) is safe.
  if(session.status==='completed'){if(type!=='gif'&&type!=='video')throw new HttpError(409,'SESSION_LOCKED','Completed session assets cannot be changed.');}else if(!['created','capturing','processing'].includes(session.status))throw new HttpError(409,'SESSION_LOCKED',`Cannot upload assets in ${session.status} status.`);
  if(type==='original'&&session.status==='processing')throw new HttpError(409,'SESSION_LOCKED','Original assets cannot be uploaded during processing.');
  const previous = session.files.filter(file => file.type === type && file.fileIndex === index).map(file => findFile(file.id));
  const ref={eventId:session.eventId,sessionId:session.id,type,filename:makeFilename(type,index)};
  const result=await receiveValidatedAsset(req,ref,type,config.UPLOAD_MAX_BYTES,index);const filename=result.filename,fileId=makeFileId();
  if(type==='original')touchSession(session.id,{status:'capturing',remoteSyncStatus:'local_only'});
  else if(type==='preview'||type==='gif'||type==='video')touchSession(session.id,{remoteSyncStatus:'local_only'});
  addFile({sessionId:session.id,id:fileId,type,fileIndex:index,filename,localPath:result.localPath,storageKey:null,remotePath:null,mimeType:result.mime,size:result.size,sha256:result.sha256,uploaded:true});if(type==='final')setFinal(session.id,fileId);for(const old of previous)if(old && old.filename!==filename)await removeAsset(old);logger.info('Photo stored',{sessionId:session.id,type,size:result.size,localFirst:true});res.status(201).json({id:fileId,type,fileIndex:index,size:result.size});
}));
router.delete('/session/:id/files/:fileId',requireSession,serializeSession(async(req,res)=>{const sid=String(req.params.id),fileId=String(req.params.fileId),session=sessionForRequest(req,sid);if(session.status==='completed'||session.status==='processing')throw new HttpError(409,'SESSION_LOCKED','Completed session assets cannot be changed.');const row=findFile(fileId);if(!row||row.session_id!==sid||row.type!=='original')throw new HttpError(404,'ORIGINAL_NOT_FOUND','Original photo was not found.');await removeAsset(row);db.prepare('DELETE FROM files WHERE id=?').run(fileId);res.status(204).end();}));
router.get('/session/:id/file/:fileId',requireSession,async(req,res)=>{const file=findFile(String(req.params.fileId));if(!file||file.session_id!==String(req.params.id))throw new HttpError(404,'FILE_NOT_FOUND','Session file was not found.');if(!await assetExists(file))throw new HttpError(404,'FILE_NOT_PRESENT','This file is not available.');res.type(file.mime_type).setHeader('cache-control','private,max-age=3600');await pipeline(await openAsset(file),res);});
router.post('/session/:id/complete',requireSession,serializeSession(async(req,res)=>{
  const session=sessionForRequest(req,String(req.params.id));
  if(session.status==='completed'){res.status(202).json(session);return;}
  const allOriginals=session.files.filter(file=>file.type==='original'),originals=allOriginals.filter(file=>file.fileIndex<session.photoCount),finals=session.files.filter(file=>file.type==='final');if(originals.length!==session.photoCount)throw new HttpError(409,'ORIGINALS_INCOMPLETE',`Expected ${session.photoCount} original photos but received ${originals.length}.`);if(!finals.length)throw new HttpError(409,'FINAL_MISSING','The final photo has not been uploaded.');
  for(const file of [...originals,...finals]){const row=findFile(file.id);if(!row||!await assetExists(row))throw new HttpError(409,'FILE_NOT_PRESENT','A required photo is missing from storage.');}
  const extraOriginals=allOriginals.filter(file=>file.fileIndex>=session.photoCount);for(const file of extraOriginals){const row=findFile(file.id);if(row)await removeAsset(row);}if(extraOriginals.length)db.prepare(`DELETE FROM files WHERE session_id=? AND type='original' AND file_index>=?`).run(session.id,session.photoCount);
  markSessionCompleted(session.id);logger.info('Session completed by client',{sessionId:session.id});
  res.status(202).json(sessionForRequest(req,session.id));
}));
export default router;
