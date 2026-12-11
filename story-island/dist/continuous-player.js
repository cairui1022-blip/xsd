import {audioTextKey} from './tts.js';

const silentAudio='data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQIAAACAgA==';

export function activateNarrationAudio(audio){
 // Safari grants playback permission to the element used during the tap.
 audio??=new Audio();
 if(!audio.getAttribute('src'))audio.src=silentAudio;
 if(audio.src===silentAudio)void audio.play().catch(()=>{});
 return audio;
}

export function continuousTextHash(paragraphs,language){
 return audioTextKey(JSON.stringify(paragraphs.map(paragraph=>paragraph.text)),language);
}

// A single native media resource can keep playing when the browser suspends page scripts.
export class ContinuousPlayer {
 constructor(track,audio,{onProgress,onPause,onWaiting,onEnded,onError,playbackRate=1}){
  this.track=track;
  this.audio=audio;
  this.objectURL=track.blob?URL.createObjectURL(track.blob):null;
  this.audio.preload='auto';
  this.audio.playbackRate=playbackRate;
  this.audio.preservesPitch=true;
  this.audio.src=this.objectURL??new URL(`./audio/continuous/${track.file}`,location.href).href;
  this.request=0;
  this.requested=false;
  const progress=()=>{
   if(!this.requested)return;
   const time=this.audio.currentTime;
   if(time!==this.lastTime){this.lastTime=time;this.clearWait();}
   this.watch();
   onProgress(time);
  };
  this.audio.onplaying=progress;
  this.audio.ontimeupdate=()=>{if(!this.audio.paused&&this.audio.readyState>=3)progress();};
  this.audio.onwaiting=()=>{if(this.requested){onWaiting();this.watch();}};
  this.audio.onstalled=()=>{if(this.requested&&this.audio.readyState<3)this.watch();};
  this.audio.onpause=()=>{
   if(!this.requested||!this.audio.paused||this.audio.ended)return;
   if(document.hidden)return;
   this.pause();
   onPause();
  };
  this.audio.onended=()=>{this.pause();onEnded();};
  this.audio.onerror=()=>{
   if(!this.requested)return;
   this.needsReload=true;
   this.pause();
   onError(new Error('整篇旁白暂时无法加载。'),this.audio.error?.code===4);
  };
  this.onError=onError;
 }
 setRate(rate){
  const safe=Math.max(0.75,Math.min(1.5,Number(rate)||1));
  this.audio.playbackRate=safe;
 }
 setVolume(volume){
  this.audio.volume=Math.max(0,Math.min(1,Number.isFinite(volume)?volume:1));
 }
 clearWait(){clearTimeout(this.timer);this.timer=null;}
 watch(){
  if(!this.requested||this.timer)return;
  const start=this.audio.currentTime;
  this.timer=setTimeout(()=>{
   this.timer=null;
   if(!this.requested)return;
   if(document.hidden||this.audio.currentTime>start){this.watch();return;}
   this.needsReload=true;
   this.pause();
   this.onError(new Error('音频缓冲超时，可从原处继续。'));
  },12000);
 }
 async play(from){
  const request=++this.request;
  this.requested=true;
  this.watch();
  try{
   if(this.needsReload){
    from??=this.audio.currentTime;
    this.needsReload=false;
    this.audio.load();
   }
   if(Number.isFinite(from))this.audio.currentTime=from;
   await this.audio.play();
  }catch(error){
   if(request!==this.request)return;
   this.pause();
   this.onError(new Error(error.name==='NotAllowedError'?'浏览器需要点按后才能播放旁白。':'无法启动整篇旁白。'),error.name==='NotSupportedError');
  }
 }
 resumeWhenVisible(){
  if(this.requested&&this.audio.paused&&!this.audio.ended)void this.play();
 }
 pause(){
  this.request++;
  this.requested=false;
  this.clearWait();
  if(!this.audio.paused)this.audio.pause();
 }
 destroy(){
  this.pause();
  this.audio.onplaying=this.audio.ontimeupdate=this.audio.onwaiting=this.audio.onstalled=null;
  this.audio.onpause=this.audio.onended=this.audio.onerror=null;
  this.audio.removeAttribute('src');
  this.audio.load();
  if(this.objectURL)URL.revokeObjectURL(this.objectURL);
 }
}
