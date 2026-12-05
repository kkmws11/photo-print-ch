import { create } from 'zustand';
import type { BoothConfig, BoothState, CapturedPhoto, LayoutDefinition, SessionDto } from '@photo-booth/shared';
import { canTransition } from './machine';
import * as api from '../api';
const revokePhoto=(photo:CapturedPhoto)=>{if(typeof URL!=='undefined'&&photo.localUrl.startsWith('blob:'))URL.revokeObjectURL(photo.localUrl);};
type ActiveSession={session:SessionDto;layout:LayoutDefinition;photos:CapturedPhoto[];state:import('@photo-booth/shared').BoothState;retakenIndices?:number[]};
const ACTIVE_SESSION_KEY='pb:active-session';
const SCREEN_FLASH_KEY='pb:screen-flash';
const VIDEO_CAPTURE_KEY='pb:video-capture';
const GIF_SLIDESHOW_KEY='pb:gif-slideshow';
const readFlag=(key:string,fallback:boolean)=>{try{if(typeof window==='undefined')return fallback;const stored=window.localStorage.getItem(key);return stored===null?fallback:stored==='1'}catch{return fallback}};
// Screen-flash is a booth hardware preference (a full white screen used as a
// continuous light for the subject), not part of any single session, so it is
// restored from the machine's own localStorage instead of the server session.
const readScreenFlash=()=>readFlag(SCREEN_FLASH_KEY,false);
// Short-video capture is a booth preference like the screen flash, not part of
// any single session: it is remembered on the machine so the operator can leave
// it on for every guest at an event. Defaults to on, matching the out-of-box booth.
const readVideoCapture=()=>readFlag(VIDEO_CAPTURE_KEY,true);
const readGifSlideshow=()=>readFlag(GIF_SLIDESHOW_KEY,true);
/**
 * Every photo update used to serialise the whole session into localStorage
 * synchronously - once per pointermove - which visibly stuttered on the slower
 * booth hardware. Writes are coalesced, and flushed when the tab is hidden or
 * closed so a refresh still restores the work in progress.
 */
let saveTimer:ReturnType<typeof setTimeout>|undefined;
let pendingState:ActiveSession|undefined;
const flushActive=()=>{if(typeof window==='undefined'||!pendingState)return;localStorage.setItem(ACTIVE_SESSION_KEY,JSON.stringify(pendingState));pendingState=undefined;};
const saveActive=(state:ActiveSession)=>{
  if(typeof window==='undefined')return;
  pendingState=state;
  clearTimeout(saveTimer);
  saveTimer=setTimeout(flushActive,400);
};
if(typeof window!=='undefined'){
  window.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')flushActive();});
  window.addEventListener('pagehide',flushActive);
}
interface BoothStore {
  state:BoothState;config:BoothConfig|null;catalogLoaded:boolean;session:SessionDto|null;layout:LayoutDefinition|null;backgroundColor:string;frameOverlay:string|null;lightingColor:string;mirror:boolean;screenFlash:boolean;videoEnabled:boolean;gifEnabled:boolean;countdown:number;photos:CapturedPhoto[];selectedPhotoId:string|null;selectedReviewPhotoId:string|null;retakeIndex:number|null;retakenIndices:number[];busy:boolean;error:string|null;
  configure:(config:BoothConfig)=>void;hydrate:(session:SessionDto,layout:LayoutDefinition,photos?:CapturedPhoto[],state?:import('@photo-booth/shared').BoothState,retakenIndices?:number[])=>void;transition:(state:BoothState)=>boolean;start:(layout?:LayoutDefinition)=>Promise<void>;selectCameraLayout:(layout:LayoutDefinition)=>Promise<boolean>;setMirror:(value:boolean)=>void;setScreenFlash:(value:boolean)=>void;setVideoEnabled:(value:boolean)=>void;setGifEnabled:(value:boolean)=>void;addPhoto:(photo:CapturedPhoto)=>void;attachFileId:(index:number,fileId:string)=>void;replacePhoto:(index:number,photo:CapturedPhoto)=>void;removeLastPhoto:()=>void;clearPhotos:()=>void;setRetakeIndex:(index:number|null)=>void;setSelectedReviewPhoto:(id:string|null)=>void;selectPhoto:(id:string|null)=>void;setBusy:(busy:boolean)=>void;setError:(error:string|null)=>void;reset:()=>void;
  setCountdown:(seconds:number)=>void;
  setBackgroundColor:(color:string)=>void;
  setFrameOverlay:(id:string|null)=>void;
}
export const useBoothStore=create<BoothStore>((set,get)=>({
  state:'IDLE',config:null,catalogLoaded:false,session:null,layout:null,backgroundColor:'#f5f0e8',frameOverlay:null,lightingColor:'#ffffff',mirror:true,screenFlash:readScreenFlash(),videoEnabled:readVideoCapture(),gifEnabled:readGifSlideshow(),countdown:7,photos:[],selectedPhotoId:null,selectedReviewPhotoId:null,retakeIndex:null,retakenIndices:[],busy:false,error:null,
  configure:config=>set(state=>({config,catalogLoaded:true,backgroundColor:state.session?state.backgroundColor:config.defaultBackground,mirror:state.session?state.mirror:config.camera.mirror,countdown:state.session?state.countdown:(config.countdown[0]??7)})),
  // A restored session lands straight on the camera, matching a fresh Start.
  hydrate:(session,layout,photos=[],state='SHOOTING',retakenIndices=[])=>{const restored={session,layout,photos,state,retakenIndices};set({session,layout,photos,state,countdown:session.countdown,backgroundColor:session.backgroundColor,lightingColor:session.lightingColor,mirror:session.mirror,selectedPhotoId:photos.at(-1)?.id??null,selectedReviewPhotoId:photos.at(-1)?.id??null,retakeIndex:null,retakenIndices,error:null});saveActive(restored);},
  transition:state=>{const current=get().state;if(current===state){set({error:null});return true;}if(!canTransition(current,state)){set({error:'ไม่สามารถไปยังขั้นตอนนี้ได้'});return false;}set({state,error:null});const value=get();if(value.session&&value.layout)saveActive({session:value.session,layout:value.layout,photos:value.photos,state,retakenIndices:value.retakenIndices});return true;},
  start:async layout=>{
    try{
      set({busy:true,error:null});
      const currentConfig=get().config??await api.getConfig();
      set({config:currentConfig,catalogLoaded:true});
      if(!layout)throw new Error('The default layout could not be loaded.');
      const countdown=currentConfig.countdown[0]??7;
      const backgroundColor=currentConfig.defaultBackground??'#f5f0e8';
      const mirror=currentConfig.camera.mirror??true;
      const lightingColor='#ffffff';
      set({countdown,backgroundColor,mirror,lightingColor});
      const session=await api.createSession(layout,countdown,backgroundColor,lightingColor,mirror);
      // A new session always starts from a clean slate, then the state machine
      // decides where the guest lands. The setup screen is gone: pressing Start
      // opens the camera immediately, and the countdown can be changed from the
      // camera's side panel before the first shot.
      get().reset();
      set({session,layout,photos:[],selectedPhotoId:null,selectedReviewPhotoId:null,retakeIndex:null,retakenIndices:[],busy:false});
      get().transition('SHOOTING');
    }catch(error){
      set({busy:false,error:error instanceof Error?error.message:'A new session could not be started.'});
    }
  },
  selectCameraLayout:async layout=>{
    const current=get();
    if(!current.session)return false;
    if(current.photos.length){set({error:'ถ่ายรูปไปแล้ว จึงเปลี่ยนกรอบไม่ได้ในเซสชันนี้'});return false;}
    try{
      set({busy:true,error:null});
      const updated=await api.patchSession(current.session,{layoutId:layout.id,layout,photoCount:layout.photoCount});
      set({session:updated,layout,busy:false});
      const next=get();
      saveActive({session:updated,layout,photos:next.photos,state:next.state,retakenIndices:next.retakenIndices});
      return true;
    }catch(error){
      set({busy:false,error:error instanceof Error?error.message:'ไม่สามารถเปลี่ยนกรอบรูปได้'});
      return false;
    }
  },
  setCountdown:countdown=>set({countdown}),
  // The background is either a flat hex colour or a `pattern:...` string. It is
  // only sent to the server when the sheet is rendered, so persisting the local
  // snapshot here is enough for a reload to keep the guest's choice.
  setBackgroundColor:color=>{set({backgroundColor:color});const current=get();if(current.session&&current.layout)saveActive({session:current.session,layout:current.layout,photos:current.photos,state:current.state,retakenIndices:current.retakenIndices});},
  // The overlay is purely a local decoration choice: it is baked into the
  // final render and never round-trips to the server, so keeping the local
  // snapshot in step with the background is all we need.
  setFrameOverlay:id=>{set({frameOverlay:id});const current=get();if(current.session&&current.layout)saveActive({session:current.session,layout:current.layout,photos:current.photos,state:current.state,retakenIndices:current.retakenIndices});},
  setMirror:value=>set({mirror:value}),
  setScreenFlash:value=>{if(typeof window!=='undefined'){try{window.localStorage.setItem(SCREEN_FLASH_KEY,value?'1':'0')}catch{/* private mode */}}set({screenFlash:value})},
  setVideoEnabled:value=>{if(typeof window!=='undefined'){try{window.localStorage.setItem(VIDEO_CAPTURE_KEY,value?'1':'0')}catch{/* private mode */}}set({videoEnabled:value})},
  setGifEnabled:value=>{if(typeof window!=='undefined'){try{window.localStorage.setItem(GIF_SLIDESHOW_KEY,value?'1':'0')}catch{/* private mode */}}set({gifEnabled:value})},

  setRetakeIndex:retakeIndex=>set({retakeIndex}),
  setSelectedReviewPhoto:selectedReviewPhotoId=>set({selectedReviewPhotoId}),
  addPhoto:photo=>{set(state=>({photos:[...state.photos,photo],selectedPhotoId:photo.id,selectedReviewPhotoId:photo.id}));const current=get();if(current.session&&current.layout)saveActive({session:current.session,layout:current.layout,photos:current.photos,state:current.state,retakenIndices:current.retakenIndices});},
  attachFileId:(index,fileId)=>{set(state=>({photos:state.photos.map(photo=>photo.index===index?{...photo,fileId}:photo)}));const current=get();if(current.session&&current.layout)saveActive({session:current.session,layout:current.layout,photos:current.photos,state:current.state,retakenIndices:current.retakenIndices});},
  replacePhoto:(index,photo)=>{set(state=>{const existing=state.photos[index];if(existing)revokePhoto(existing);const next=[...state.photos];next[index]=photo;const nextRetaken=state.retakenIndices.includes(index)?state.retakenIndices:[...state.retakenIndices,index];return {photos:next,selectedPhotoId:photo.id,selectedReviewPhotoId:photo.id,retakeIndex:null,retakenIndices:nextRetaken};});const current=get();if(current.session&&current.layout)saveActive({session:current.session,layout:current.layout,photos:current.photos,state:current.state,retakenIndices:current.retakenIndices});},
  removeLastPhoto:()=>{const photos=get().photos,last=photos.at(-1);if(last)revokePhoto(last);set({photos:photos.slice(0,-1),selectedPhotoId:photos.at(-2)?.id??null,selectedReviewPhotoId:photos.at(-2)?.id??null});const current=get();if(current.session&&current.layout)saveActive({session:current.session,layout:current.layout,photos:current.photos,state:current.state,retakenIndices:current.retakenIndices});},
  clearPhotos:()=>{get().photos.forEach(revokePhoto);set({photos:[],selectedPhotoId:null,selectedReviewPhotoId:null,retakeIndex:null,retakenIndices:[]});const current=get();if(current.session&&current.layout)saveActive({session:current.session,layout:current.layout,photos:[],state:current.state,retakenIndices:[]});},

  selectPhoto:id=>set({selectedPhotoId:id}),
  setBusy:busy=>set({busy}),
  setError:error=>set({error}),
  reset:()=>{if(typeof window!=='undefined'){clearTimeout(saveTimer);pendingState=undefined;localStorage.removeItem(ACTIVE_SESSION_KEY);}get().photos.forEach(revokePhoto);set({state:'IDLE',session:null,layout:null,photos:[],selectedPhotoId:null,selectedReviewPhotoId:null,retakeIndex:null,retakenIndices:[],busy:false,error:null,frameOverlay:null})}
}));
