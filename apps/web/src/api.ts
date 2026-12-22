import type { BoothConfig, LayoutDefinition, PrintJobDto, PrintJobStatus, PublicSessionDto, SessionDto } from '@photo-booth/shared';
export class ApiError extends Error {
  constructor(public status: number, public code: string | undefined, message: string) {
    super(message);
  }
}
export const isSessionAccessError = (error: unknown): boolean =>
  error instanceof ApiError && (error.code === 'SESSION_AUTH_REQUIRED' || error.code === 'SESSION_NOT_FOUND');

function reportSessionAccessError(path: string, error: ApiError, headers?: HeadersInit) {
  const match = /^\/session\/([^/]+)(?:\/|$)/.exec(path);
  if (!match || !isSessionAccessError(error) || typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('photo-booth:session-access-error', {
    detail: { id: decodeURIComponent(match[1]!), token: new Headers(headers).get('x-session-token') }
  }));
}

const request = async <T>(path: string, init: RequestInit = {}): Promise<T> => {
  const response = await fetch(`/api${path}`, {
    ...init,
    headers: init.body && !(init.body instanceof Blob)
      ? { 'content-type': 'application/json', ...init.headers }
      : init.headers
  });
  const body = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    const detail = (body as { error?: { code?: string; message?: string } } | null)?.error;
    const error = new ApiError(response.status, detail?.code, detail?.message ?? 'The server could not complete this request.');
    reportSessionAccessError(path, error, init.headers);
    throw error;
  }
  return body as T;
};
export const getConfig=()=>request<BoothConfig>('/config');
export interface StatsBucket{sessions:number;photos:number;completed:number}
export interface StatsTotal{sessions:number;photos:number;completed:number;failed:number;finals:number}
export interface BoothStats{
  resetAt:string;
  today:StatsBucket;
  total:StatsTotal;
  allTime:StatsTotal;
  downloads:number;
  storage:{usedBytes:number;capacityBytes:number};
  uploadQueue:number;
  booth:{camera_status:string;booth_status:string;last_heartbeat_at:string|null};
}
export const getStats=(key:string)=>request<BoothStats>('/stats',{headers:{'x-local-admin-key':key}});
export type OperatorHealth={status:string;service?:string;mode?:string;storageDriver?:string;time?:string;storageAvailable:boolean;storage?:{online:boolean;driver:string;path?:string};remote?:{online:boolean;configured:boolean;detail?:string}};
export type AdminSessionRow={id:string;status:string;layoutId:string;photoCount:number;createdAt:string;completedAt:string|null;remoteSyncStatus:string};
export const getHealth=(key:string)=>request<OperatorHealth>('/operator/health',{headers:{'x-local-admin-key':key}});
export const getSessions=(key:string,limit=8)=>request<AdminSessionRow[]>(`/sessions?limit=${limit}`,{headers:{'x-local-admin-key':key}});
export const resetStats=(key:string)=>request<{resetAt:string}>('/stats/reset',{method:'POST',headers:{'x-local-admin-key':key}});
export const getSettings=(key:string)=>request<BoothConfig>('/settings',{headers:{'x-local-admin-key':key}});
export const saveSettings=(key:string,config:BoothConfig)=>request<BoothConfig>('/settings',{method:'PUT',headers:{'x-local-admin-key':key,'content-type':'application/json'},body:JSON.stringify(config)});
export interface FrameCell{x:number;y:number;width:number;height:number}
export interface FrameOverlayDto{id:string;name:string;cells:FrameCell[];enabled:boolean;sort:number;createdAt:string;updatedAt:string;fileUrl:string}
/** Guests see only the frames the operator has enabled. */
export const getPublicFrames=()=>request<{frames:FrameOverlayDto[]}>('/public/frames');
/** Admin: every frame, including disabled ones, with geometry for the studio. */
export const adminListFrames=(key:string)=>request<{frames:FrameOverlayDto[]}>('/admin/frames',{headers:{'x-local-admin-key':key}});
export const adminCreateFrame=(key:string,input:{name:string;image:string;cells:FrameCell[]})=>request<{frame:FrameOverlayDto}>('/admin/frames',{method:'POST',headers:{'x-local-admin-key':key,'content-type':'application/json'},body:JSON.stringify(input)});
export const adminUpdateFrame=(key:string,id:string,patch:{name?:string;cells?:FrameCell[];enabled?:boolean;sort?:number})=>request<{frame:FrameOverlayDto}>(`/admin/frames/${encodeURIComponent(id)}`,{method:'PATCH',headers:{'x-local-admin-key':key,'content-type':'application/json'},body:JSON.stringify(patch)});
export const adminDeleteFrame=(key:string,id:string)=>request<{ok:boolean}>(`/admin/frames/${encodeURIComponent(id)}`,{method:'DELETE',headers:{'x-local-admin-key':key}});
/** Upload one idle-screen ad image; returns the public URL to store in config.displayAds. */
export const adminUploadDisplayAd=(key:string,image:string)=>request<{url:string}>('/admin/display-ads',{method:'POST',headers:{'x-local-admin-key':key,'content-type':'application/json'},body:JSON.stringify({image})});
export const adminDeleteDisplayAd=(key:string,url:string)=>request<{ok:boolean}>(`/admin/display-ads/${encodeURIComponent(url.split('/').pop() ?? '')}`,{method:'DELETE',headers:{'x-local-admin-key':key}});
export const createSession=(layout:LayoutDefinition,countdown:number,backgroundColor:string,lightingColor:string,mirror:boolean)=>request<SessionDto>('/session',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({layoutId:layout.id,layout,photoCount:layout.photoCount,countdown,backgroundColor,lightingColor,mirror})});
const sessionHeaders=(session:SessionDto)=>({'x-session-token':session.sessionToken??session.publicToken});
export const getSession=async(id:string,token:string)=>request<SessionDto>(`/session/${encodeURIComponent(id)}`,{headers:{'x-session-token':token}});
export const patchSession=(session:SessionDto,patch:Record<string,unknown>)=>request<SessionDto>(`/session/${encodeURIComponent(session.id)}`,{method:'PATCH',headers:{...sessionHeaders(session),'content-type':'application/json'},body:JSON.stringify(patch)});
export const uploadAsset=(session:SessionDto,type:'original'|'final'|'preview'|'gif'|'video',index:number,blob:Blob)=>request<{id:string;type:string;fileIndex:number;size:number}>(`/session/${encodeURIComponent(session.id)}/files/${type}/${index}`,{method:'POST',headers:{...sessionHeaders(session)},body:blob});
export const completeSession=(session:SessionDto)=>request<SessionDto>(`/session/${encodeURIComponent(session.id)}/complete`,{method:'POST',headers:sessionHeaders(session),body:'{}'});
export const deleteOriginal=(session:SessionDto,fileId:string)=>request<void>(`/session/${encodeURIComponent(session.id)}/files/${encodeURIComponent(fileId)}`,{method:'DELETE',headers:sessionHeaders(session)});
export const revokeShare=(session:SessionDto)=>request<void>(`/session/${encodeURIComponent(session.id)}/share`,{method:'DELETE',headers:sessionHeaders(session)});
export const getPublicSession=(token:string)=>request<PublicSessionDto>(`/public/${encodeURIComponent(token)}`);
export const publicFileUrl=(token:string,fileId:string)=>`/api/public/${encodeURIComponent(token)}/file/${encodeURIComponent(fileId)}`;
/** Ask the server for an attachment so direct downloads still work when a mobile
 * browser ignores the HTML download attribute. */
export const publicFileDownloadUrl=(url:string)=>`${url}${url.includes('?')?'&':'?'}download=1`;
const blobUrls=new Map<string,string>();
const inflight=new Map<string,Promise<string>>();
const tokenOf=(session:SessionDto)=>session.sessionToken??session.publicToken;
/**
 * Session photos are fetched with the `x-session-token` header and handed to the
 * DOM as blob URLs. The token used to travel in the query string, which put a
 * full-access credential into access logs, browser history and the Referer of
 * every outbound request. Blobs are cached per session+file so the thumbnails
 * and the editor share one download, and released by `revokeSessionFiles`.
 */
export const sessionFileBlobUrl=async(session:SessionDto,fileId:string):Promise<string>=>{
  const key=`${session.id}:${fileId}`;
  const cached=blobUrls.get(key);
  if(cached)return cached;
  const pending=inflight.get(key);
  if(pending)return pending;
  let task!: Promise<string>;
  task=(async()=>{
    const path = `/session/${encodeURIComponent(session.id)}/file/${encodeURIComponent(fileId)}`;
    const headers = { 'x-session-token': tokenOf(session) };
    const response = await fetch(`/api${path}`, { headers });
    if (!response.ok) {
      const body = await response.json().catch(() => null) as { error?: { code?: string; message?: string } } | null;
      const error = new ApiError(response.status, body?.error?.code, body?.error?.message ?? 'This photo could not be loaded from the booth.');
      reportSessionAccessError(path, error, headers);
      throw error;
    }
    const blob=await response.blob();
    if(inflight.get(key)!==task)throw new Error('Session file was released.');
    const url=URL.createObjectURL(blob);
    blobUrls.set(key,url);
    return url;
  })();
  inflight.set(key,task);
  try{return await task;}finally{if(inflight.get(key)===task)inflight.delete(key);}
};
export const revokeSessionFiles=(sessionId:string):void=>{for(const key of inflight.keys())if(key.startsWith(`${sessionId}:`))inflight.delete(key);for(const [key,url] of blobUrls)if(key.startsWith(`${sessionId}:`)){URL.revokeObjectURL(url);blobUrls.delete(key);}};
export const downloadAllUrl=(token:string)=>`/api/public/${encodeURIComponent(token)}/download-all`;
export const heartbeat=(cameraStatus:string,boothStatus:'ready'|'offline'|'session')=>void fetch('/api/booth/heartbeat',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({cameraStatus,boothStatus}),keepalive:true}).catch(()=>undefined);

export const requestPrintJob = (token: string) =>
  request<{ printJob: PrintJobDto; staffScanUrl: string }>(`/public/${encodeURIComponent(token)}/print-request`, {
    method: 'POST'
  });

export const getPrintStatus = (token: string) =>
  request<{ printJob: PrintJobDto | null; staffScanUrl: string | null; printEnabled?: boolean }>(`/public/${encodeURIComponent(token)}/print-status`);

export interface StaffPrintQueueResponse {
  jobs: PrintJobDto[];
  counts: { total: number; pendingScan: number; queued: number; completed: number };
  printEnabled?: boolean;
}

export const getStaffPrintQueue = (key: string, status?: string) =>
  request<StaffPrintQueueResponse>(`/staff/print-queue${status ? `?status=${encodeURIComponent(status)}` : ''}`, {
    headers: { 'x-local-admin-key': key }
  });

export const scanStaffPrintQueue = (key: string, id: string) =>
  request<PrintJobDto>(`/staff/print-queue/${encodeURIComponent(id)}/scan`, {
    method: 'POST',
    headers: { 'x-local-admin-key': key }
  });

export const updateStaffPrintQueueStatus = (key: string, id: string, status: PrintJobStatus) =>
  request<PrintJobDto>(`/staff/print-queue/${encodeURIComponent(id)}/status`, {
    method: 'POST',
    headers: { 'x-local-admin-key': key, 'content-type': 'application/json' },
    body: JSON.stringify({ status })
  });

export const completeStaffPrintJob = (key: string, id: string) =>
  request<PrintJobDto>(`/staff/print-queue/${encodeURIComponent(id)}/complete`, {
    method: 'POST',
    headers: { 'x-local-admin-key': key }
  });

export const deleteStaffPrintJob = (key: string, id: string) =>
  request<void>(`/staff/print-queue/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { 'x-local-admin-key': key }
  });

export const togglePrintEnabled = (key: string, enabled: boolean) =>
  request<{ printEnabled: boolean }>('/staff/toggle-print', {
    method: 'POST',
    headers: { 'x-local-admin-key': key, 'content-type': 'application/json' },
    body: JSON.stringify({ enabled })
  });



