import type { Readable } from 'node:stream';
import { createReadStream, existsSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, stat } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { Request } from 'express';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { config } from './config.js';
import { EVENT_ID_ERROR, EVENT_ID_PATTERN } from '@photo-booth/shared';
import { logger } from './logger.js';
import { HttpError, id } from './util.js';

export type StoredType = 'original' | 'final' | 'preview' | 'session' | 'gif' | 'video';
const folders: Record<StoredType, string> = { original: 'original', final: 'final', preview: 'preview', session: '', gif: 'gif', video: 'video' };
const allowed = new Set<StoredType>(['original', 'final', 'preview', 'session', 'gif', 'video']);
export type AssetRef={eventId:string;sessionId:string;type:StoredType;filename:string};
export function assetKey(ref:AssetRef){validateRef(ref);return `events/${ref.eventId}/sessions/${ref.sessionId}${ref.type==='session'?'':`/${folders[ref.type]}`}/${ref.filename}`;}
export function validateEventId(eventId:string){if(!EVENT_ID_PATTERN.test(eventId))throw new HttpError(400,'INVALID_EVENT_ID',EVENT_ID_ERROR);return eventId;}
export function validateRef(ref:AssetRef){if(!EVENT_ID_PATTERN.test(ref.eventId)||!/^PB-\d{8}-[A-F0-9]{8}$/.test(ref.sessionId))throw new HttpError(400,'INVALID_ID','Asset identifier is invalid.');if(!allowed.has(ref.type))throw new HttpError(400,'INVALID_FILE_TYPE','Asset type is invalid.');if(!/^[a-zA-Z0-9._-]{1,120}$/.test(ref.filename)||ref.filename==='.'||ref.filename==='..')throw new HttpError(400,'INVALID_FILENAME','Filename is invalid.');return ref;}
export function assetDirectory(eventId:string,sid:string,type:StoredType){return join(config.storageRoot,'events',eventId,'sessions',sid,folders[type]);}
export function safeAssetPath(eventId:string,sid:string,type:StoredType,filename:string){validateRef({eventId,sessionId:sid,type,filename});const directory=resolve(assetDirectory(eventId,sid,type)),path=resolve(directory,filename),inside=relative(directory,path);if(!inside||inside==='..'||inside.startsWith(`..${sep}`)||isAbsolute(inside))throw new HttpError(400,'INVALID_PATH','Asset path is invalid.');return path;}
/**
 * Asset locations are written to the database relative to DATA_DIR/sessions.
 * An absolute path pins the booth to one machine: move the folder, change
 * DATA_DIR, or restore a backup somewhere else and every stored photo 404s even
 * though the bytes are still sitting on disk.
 */
const toStoredPath=(absolute:string)=>relative(config.storageRoot,absolute);
const insideStorageRoot=(path:string)=>{const inside=relative(config.storageRoot,path);return Boolean(inside)&&inside!=='..'&&!inside.startsWith(`..${sep}`)&&!isAbsolute(inside);};
export const signature=(header:Buffer)=>{if(header[0]===0xff&&header[1]===0xd8&&header[2]===0xff)return{mime:'image/jpeg'};if(header.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return{mime:'image/png'};if(header.subarray(0,4).toString('ascii')==='RIFF'&&header.subarray(8,12).toString('ascii')==='WEBP')return{mime:'image/webp'};if(header.subarray(0,6).toString('ascii')==='GIF87a'||header.subarray(0,6).toString('ascii')==='GIF89a')return{mime:'image/gif'};if(header[0]===0x1a&&header[1]===0x45&&header[2]===0xdf&&header[3]===0xa3)return{mime:'video/webm'};if(header.length>=8&&header.subarray(4,8).toString('ascii')==='ftyp')return{mime:'video/mp4'};return null;};
export async function receiveValidatedAsset(req:Request,ref:AssetRef,kind:StoredType,maxBytes:number,index=0){const temporary=join(config.tempStorageRoot,`${randomUUID()}.part`);try{const result=await receiveToTemp(req,temporary,kind,maxBytes);const filename=makeFilename(kind,index,result.mime);const target=safeAssetPath(ref.eventId,ref.sessionId,kind,filename);await mkdir(dirname(target),{recursive:true});await rename(temporary,target);return{...result,filename,key:null,localPath:toStoredPath(target)};}catch(error){// receiveToTemp() already removes its own temp file, but anything that fails
// *after* it returns (path validation, mkdir, rename) would strand a .part file
// in data/tmp forever. That leak is what quietly filled the booth's disk.
await rm(temporary,{force:true});throw error;}}
async function receiveToTemp(req:Request,temporary:string,kind:StoredType,maxBytes:number){const declared=Number(req.header('content-length')??0);if(declared>maxBytes)throw new HttpError(413,'FILE_TOO_LARGE','This file is larger than the configured upload limit.');let size=0;const headerChunks:Buffer[]=[];const guard=new Transform({transform(chunk:Buffer,_encoding,callback){size+=chunk.length;if(size>maxBytes)return callback(new HttpError(413,'FILE_TOO_LARGE','This file is larger than the configured upload limit.'));if(Buffer.concat(headerChunks).length<16)headerChunks.push(Buffer.from(chunk.subarray(0,16)));callback(null,chunk);}});await mkdir(dirname(temporary),{recursive:true});try{await pipeline(req,guard,(await import('node:fs')).createWriteStream(temporary,{flags:'wx'}));const detected=signature(Buffer.concat(headerChunks));if(kind==='session'){if(size===0||size>2*1024*1024)throw new HttpError(415,'INVALID_METADATA','Session metadata is invalid.');try{const metadata=JSON.parse(await readFile(temporary,'utf8'));if(!metadata||typeof metadata!=='object'||Array.isArray(metadata))throw new Error('not an object');}catch{throw new HttpError(415,'INVALID_METADATA','Session metadata must be a JSON object.');}}else if(kind==='gif'){if(detected?.mime!=='image/gif'&&detected?.mime!=='video/webm'&&detected?.mime!=='video/mp4')throw new HttpError(415,'INVALID_FILE_CONTENT','The uploaded file content is not a supported GIF or video.');}else if(kind==='video'){if(detected?.mime!=='video/webm'&&detected?.mime!=='video/mp4')throw new HttpError(415,'INVALID_FILE_CONTENT','The uploaded file content is not a supported video.');}else if(!detected?.mime.startsWith('image/'))throw new HttpError(415,'INVALID_FILE_CONTENT','The uploaded file content is not a supported image.');return{size,mime:kind==='session'?'application/json':detected!.mime,sha256:await hashFile(temporary)};}catch(error){await rm(temporary,{force:true});throw error;}}
type FileRef={local_path?:string|null;filename:string;type:StoredType;event_id:string;session_id:string};
/**
 * Turn a `files` row into an absolute path. Relative values (the current
 * format) are joined onto the storage root. Absolute values are legacy rows
 * written by a machine that may no longer exist, so they are only honoured when
 * the file is still on disk and still inside the storage root; otherwise the
 * canonical path described by the row itself is used.
 */
function locate(file:FileRef,options:{allowOutside?:boolean}={}):string{
  const stored=file.local_path;
  if(stored){
    if(!isAbsolute(stored))return join(config.storageRoot,stored);
    if(insideStorageRoot(stored))return stored;
    if(options.allowOutside&&existsSync(stored))return stored;
  }
  return safeAssetPath(file.event_id,file.session_id,file.type,file.filename);
}
/** Where the bytes live right now. */
export function resolveAssetPath(file:FileRef):string{return locate(file,{allowOutside:true});}
/** Where a delete should act. Never points outside the storage root. */
export function resolveRemovalPath(file:FileRef):string{return locate(file);}
export async function openAsset(file:FileRef):Promise<Readable>{if(!file.local_path)throw new HttpError(404,'FILE_NOT_PRESENT','Stored file was not found.');return createReadStream(resolveAssetPath(file)) as unknown as Readable;}
export async function assetExists(file:FileRef){if(!file.local_path)return false;try{return (await stat(resolveAssetPath(file))).isFile();}catch{return false;}}
export async function removeAsset(file:Partial<FileRef>){if(!file.local_path)return;try{await rm(resolveRemovalPath(file as FileRef),{force:true});}catch(error){logger.warn('Asset removal failed',{path:file.local_path,error:String(error)});}}
export const hashFile=(path:string)=>new Promise<string>((resolveHash,reject)=>{const hash=createHash('sha256'),stream=createReadStream(path);stream.on('data',chunk=>hash.update(chunk));stream.on('end',()=>resolveHash(hash.digest('hex')));stream.on('error',reject);});
/**
 * The slot index is part of the name for every type. `final` and `preview` used
 * to ignore it, so index 0 and index 1 of the same type silently overwrote one
 * another and the download ZIP ended up with duplicate entries. Index 0 keeps
 * the plain `<type>.jpg` name so every photo captured before this change stays
 * readable without renaming anything on disk.
 */
const extForContent = (contentType: string) => {
  const base = (contentType || '').split(';')[0]?.trim().toLowerCase() ?? '';
  if (base === 'image/png') return 'png';
  if (base === 'image/webp') return 'webp';
  if (base === 'image/gif') return 'gif';
  if (base === 'video/webm') return 'webm';
  if (base === 'video/mp4') return 'mp4';
  return 'jpg';
};
export const makeFilename=(type:StoredType,index=0,contentType='')=>{
  if(type==='original')return`original-${String(index+1).padStart(2,'0')}.${extForContent(contentType)}`;
  if(type==='gif')return `${contentType.includes('gif')?'gif':'slideshow'}${index>0?'-'+(index+1):''}.${contentType.includes('gif')?'gif':contentType.includes('mp4')?'mp4':'webm'}`;
  if(type==='video')return index>0?(contentType.includes('mp4')?`video-${index+1}.mp4`:`video-${index+1}.webm`):contentType.includes('mp4')?'video.mp4':'video.webm';
  const ext=extForContent(contentType);
  return index>0?`${type}-${index+1}.${ext}`:`${type}.${ext}`;
};
export const makeFileId=()=>id('file');
export { createReadStream };
