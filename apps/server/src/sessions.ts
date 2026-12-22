import type { FileType, LayoutDefinition, PublicSessionDto, SessionDto, SessionStatus } from '@photo-booth/shared';
import { config } from './config.js';
import { db, getBoothConfig } from './db.js';
import { accessToken, HttpError, now, publicToken, sessionId } from './util.js';

type Row = { id:string;public_token:string;session_token:string;event_id:string;status:SessionStatus;layout_id:string;layout_json:string;photo_count:number;countdown:number;background_color:string;lighting_color:string;mirror:number;remote_sync_status:string;final_file_id:string|null;failure_reason:string|null;created_at:string;updated_at:string;completed_at:string|null;edit_json:string|null };
type StoredFile = { id:string;session_id:string;event_id:string;type:FileType;file_index:number;filename:string;local_path:string|null;storage_key?:string|null;remote_path?:string|null;mime_type:string;size:number;uploaded:number;created_at?:string };
export function getSession(sid: string, publicShareUrl = config.publicShareUrl): SessionDto {
  const r = db.prepare('SELECT * FROM sessions WHERE id=?').get(sid) as Row|undefined;
  if (!r) throw new HttpError(404, 'SESSION_NOT_FOUND', 'Session was not found.');
  const files = db.prepare(`SELECT id,type,file_index,filename,mime_type,size,uploaded,created_at FROM files WHERE session_id=? AND type IN ('original','final','preview','gif','video') ORDER BY created_at,file_index`).all(sid) as Array<{id:string;type:FileType;file_index:number;filename:string;mime_type:string;size:number;uploaded:number;created_at:string}>;
  let layout: LayoutDefinition | undefined;
  if (r.layout_json) {
    try { layout = JSON.parse(r.layout_json) as LayoutDefinition; } catch { /* ignore */ }
  }
  let editJson: unknown;
  if (r.edit_json) {
    try { editJson = JSON.parse(r.edit_json); } catch { editJson = undefined; }
  }
  return { id:r.id,sessionToken:r.session_token,publicToken:r.public_token,eventId:r.event_id,status:r.status,layoutId:r.layout_id,layout,photoCount:r.photo_count,countdown:r.countdown,backgroundColor:r.background_color,lightingColor:r.lighting_color,mirror:Boolean(r.mirror),remoteSyncStatus:r.remote_sync_status as SessionDto['remoteSyncStatus'],files:files.map(f=>({id:f.id,type:f.type,fileIndex:f.file_index,filename:f.filename,mimeType:f.mime_type,size:f.size,uploaded:Boolean(f.uploaded),createdAt:f.created_at})),finalFileId:r.final_file_id,failureReason:r.failure_reason,createdAt:r.created_at,updatedAt:r.updated_at,completedAt:r.completed_at,publicUrl:`${publicShareUrl.replace(/\/$/, '')}/p/${r.public_token}`,branding:getBoothConfig().branding,editJson };
}

export function getPublicSession(sid: string): PublicSessionDto {
  const { sessionToken: _sessionToken, publicToken: _publicToken, publicUrl: _publicUrl, editJson: _editJson, ...session } = getSession(sid);
  return session;
}
export function createSession(input:{layoutId:string;layout:unknown;photoCount:number;countdown:number;backgroundColor:string;lightingColor:string;mirror:boolean;publicToken?:string;sessionToken?:string}, publicShareUrl = config.publicShareUrl) {
  const sid=sessionId(), shareToken=input.publicToken??publicToken(), privateToken=input.sessionToken??accessToken(), stamp=now();
  db.prepare(`INSERT INTO sessions (id,public_token,session_token,event_id,status,layout_id,layout_json,photo_count,countdown,background_color,lighting_color,mirror,remote_sync_status,created_at,updated_at) VALUES (?,?,?,?,'created',?,?,?,?,?,?,?,?,?,?)`).run(sid,shareToken,privateToken,getBoothConfig().event.id,input.layoutId,JSON.stringify(input.layout),input.photoCount,input.countdown,input.backgroundColor,input.lightingColor,input.mirror?1:0,config.localOnly?'local_only':'pending',stamp,stamp);
  return getSession(sid, publicShareUrl);
}
export function touchSession(sid:string,patch:Record<string,unknown>) {
  const fields:Record<string,string>={status:'status',layoutId:'layout_id',layout:'layout_json',photoCount:'photo_count',countdown:'countdown',backgroundColor:'background_color',lightingColor:'lighting_color',mirror:'mirror',editJson:'edit_json',remoteSyncStatus:'remote_sync_status'};
  const sets:string[]=[];const values:unknown[]=[];
  for(const [key,column] of Object.entries(fields)){if(!(key in patch))continue;let value=patch[key];if(key==='mirror')value=value?1:0;if(key==='editJson'||key==='layout')value=JSON.stringify(value);sets.push(`${column}=?`);values.push(value);}
  if(sets.length){sets.push('updated_at=?');values.push(now(),sid);db.prepare(`UPDATE sessions SET ${sets.join(',')} WHERE id=?`).run(...values);}
}
export function addFile(i:{sessionId:string;id:string;type:FileType;fileIndex:number;filename:string;localPath:string|null;storageKey?:string|null;remotePath?:string|null;mimeType:string;size:number;sha256:string;uploaded?:boolean}) {
  const persist=db.transaction(()=>{
    db.prepare('DELETE FROM files WHERE session_id=? AND type=? AND file_index=? AND id<>?').run(i.sessionId,i.type,i.fileIndex,i.id);
    db.prepare(`INSERT INTO files (id,session_id,type,file_index,filename,local_path,storage_key,remote_path,mime_type,size,sha256,uploaded,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET local_path=excluded.local_path,storage_key=excluded.storage_key,remote_path=excluded.remote_path,mime_type=excluded.mime_type,size=excluded.size,sha256=excluded.sha256,uploaded=excluded.uploaded`).run(i.id,i.sessionId,i.type,i.fileIndex,i.filename,i.localPath,i.storageKey??null,i.remotePath??null,i.mimeType,i.size,i.sha256,i.uploaded?1:0,now());
  });
  persist();
}
export function findFile(fileId:string){return db.prepare('SELECT f.*,s.event_id FROM files f JOIN sessions s ON s.id=f.session_id WHERE f.id=?').get(fileId) as StoredFile|undefined;}
export function findPublicFile(token:string,fileId:string){return db.prepare('SELECT f.*,s.event_id FROM files f JOIN sessions s ON s.id=f.session_id WHERE s.public_token=? AND f.id=?').get(token,fileId) as StoredFile|undefined;}
export function findSessionFile(sid:string,fileId:string){return db.prepare('SELECT f.*,s.event_id FROM files f JOIN sessions s ON s.id=f.session_id WHERE f.session_id=? AND f.id=?').get(sid,fileId) as StoredFile|undefined;}
export function listFiles(sid:string){return db.prepare('SELECT f.*,s.event_id FROM files f JOIN sessions s ON s.id=f.session_id WHERE f.session_id=? ORDER BY f.file_index').all(sid) as StoredFile[];}
export function setFinal(sid:string,fileId:string){db.prepare(`UPDATE sessions SET final_file_id=?,status='processing',updated_at=? WHERE id=?`).run(fileId,now(),sid);}
export function markSessionCompleted(sid:string){db.prepare(`UPDATE sessions SET status='completed',completed_at=COALESCE(completed_at,?),updated_at=? WHERE id=? AND status!='completed'`).run(now(),now(),sid);}
