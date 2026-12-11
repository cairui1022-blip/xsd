// Browsers fetch prepared narration or play audio returned by the owner's Mac.
import {deadline} from './speech.js';
export const TTS_CACHE='story-island-qwen-audio-v1';
const VOICE_CONFIG_HISTORY='story-island-voice-config-history-v1';
const MAX_AUDIO_BYTES=25*1024*1024;
export const vivianInstructions={
 zh:'用温暖、自然、轻柔的语气讲儿童故事。保持清晰的发音和自然的句间停顿，不要夸张表演，也不要耳语。',
 en:"Tell this children's story in a warm, gentle and natural voice. Speak clearly with natural pauses. Avoid exaggerated acting or whispering."
};
export const isVivianNarration=(config,language)=>
 config?.model==='mlx-community/Qwen3-TTS-12Hz-1.7B-CustomVoice-8bit'&&
 config.voices?.[language]==='Vivian'&&config.instructions?.[language]===vivianInstructions[language];
const profiles={
 'qwen-pack':{
  path:'./audio/qwen/',config:'./qwen-config.json',extension:'wav',
  cache:TTS_CACHE,label:'Qwen 旁白'
 },
 'story-pack':{
  path:'./audio/stories/',config:'./story-voice-config.json',extension:'mp3',
  cache:'story-island-narration-v1',label:'故事旁白'
 }
};
const abortError=()=>new DOMException('已停止朗读','AbortError');
const ensureActive=signal=>{if(signal?.aborted)throw abortError();};
const sha256=async bytes=>Array.from(
 new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),byte=>byte.toString(16).padStart(2,'0')
).join('');

export function audioKey(config,text,language){
 return sha256(new TextEncoder().encode([
  config.model,config.revision,language,config.voices[language],config.instructions[language],text.trim()
 ].join('\n')));
}
export const audioTextKey=(text,language)=>sha256(new TextEncoder().encode(language+'\n'+text.trim()));

export function serviceURL(value){
 let url;
 try{url=new URL(value);}catch{throw new Error('请填写完整的 Qwen 服务 HTTPS 地址。');}
 if(url.username||url.password||url.search||url.hash)throw new Error('服务地址不能包含密码、查询参数或片段。');
 const loopback=['localhost','127.0.0.1','[::1]'].includes(url.hostname);
 if(url.protocol!=='https:'&&!(url.protocol==='http:'&&loopback))throw new Error('请填写 HTTPS 地址，或使用这台设备的本机地址。');
 url.pathname=url.pathname.replace(/\/$/,'')+'/';
 return url.href;
}

export async function storyWAV(parts,getAudio){
 const Context=window.OfflineAudioContext||window.webkitOfflineAudioContext;
 if(!Context)throw new Error('此浏览器无法导出 WAV 旁白。');
 const sampleRate=24000,context=new Context(1,1,sampleRate);
 const chunks=[];
 let dataSize=0;
 for(const [index,part] of parts.entries()){
  const clip=await getAudio(part,index);
  const decoded=await context.decodeAudioData(await clip.arrayBuffer());
  const samples=decoded.getChannelData(0),bytes=new DataView(new ArrayBuffer(samples.length*2));
  for(let i=0;i<samples.length;i++)bytes.setInt16(i*2,Math.max(-32768,Math.min(32767,samples[i]*32768)),true);
  chunks.push(bytes.buffer);
  dataSize+=bytes.byteLength;
  if(index+1<parts.length){
   const pause=new ArrayBuffer((parts[index+1].language!==part.language?0.44:0.32)*sampleRate*2);
   chunks.push(pause);
   dataSize+=pause.byteLength;
  }
 }
 const header=new DataView(new ArrayBuffer(44));
 const label=(offset,text)=>[...text].forEach((char,i)=>header.setUint8(offset+i,char.charCodeAt(0)));
 label(0,'RIFF');header.setUint32(4,dataSize+36,true);
 label(8,'WAVE');label(12,'fmt ');header.setUint32(16,16,true);
 header.setUint16(20,1,true);header.setUint16(22,1,true);
 header.setUint32(24,sampleRate,true);header.setUint32(28,sampleRate*2,true);
 header.setUint16(32,2,true);header.setUint16(34,16,true);
 label(36,'data');header.setUint32(40,dataSize,true);
 return new Blob([header.buffer,...chunks],{type:'audio/wav'});
}

async function request(url,options={},signal,{timeout=240000,asset=false,label='Qwen 音频'}={}){
 ensureActive(signal);
 const control=new AbortController(),abort=()=>control.abort();
 signal?.addEventListener('abort',abort,{once:true});
 let timedOut=false;
 const timer=setTimeout(()=>{timedOut=true;control.abort();},timeout);
 try{
  const address=new URL(url,location.href);
  const loopback=address.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(address.hostname);
  const r=await fetch(url,{...options,...(loopback?{targetAddressSpace:'loopback'}:{}),signal:control.signal,redirect:'error',credentials:'omit',cache:'no-store'});
  if(!r.ok){
   if(!asset&&r.status===401)throw new Error('Qwen 服务访问口令不正确。');
   if(!asset&&r.status===429)throw new Error('Qwen 正在处理其他朗读，请稍后再试。');
   throw new Error(label+'请求失败（HTTP '+r.status+'）。');
  }
  if(Number(r.headers.get('Content-Length'))>MAX_AUDIO_BYTES)throw new Error('音频超过单段大小限制。');
  const reader=r.body?.getReader();
  let body;
  if(reader){
   const chunks=[];
   let size=0;
   while(true){
    const next=await reader.read();
    if(next.done)break;
    size+=next.value.byteLength;
    if(size>MAX_AUDIO_BYTES){
     await reader.cancel();
     throw new Error('音频超过单段大小限制。');
    }
    chunks.push(next.value);
   }
   body=await new Blob(chunks).arrayBuffer();
  }else body=await r.arrayBuffer();
  ensureActive(signal);
  return {r,body};
 }catch(error){
  if(signal?.aborted)throw abortError();
  if(asset&&(timedOut||error instanceof TypeError))throw new Error('暂时无法下载'+label+'，请检查网络后重试。');
  if(timedOut)throw new Error(timeout===240000?'Qwen 合成超时，请确认 Mac 服务在线。':'连接 Qwen 服务超时，请确认 Mac 服务在线。');
  if(error instanceof TypeError)throw new Error('无法连接 Qwen 服务，请检查地址、HTTPS 和服务允许访问的网站列表。');
  throw error;
 }finally{
  clearTimeout(timer);
  signal?.removeEventListener('abort',abort);
 }
}

function parseJSON(bytes){
 try{return JSON.parse(new TextDecoder().decode(bytes));}
 catch{throw new Error('语音服务返回了无效的数据。');}
}

function validClip(entry,key,extension){
 return entry?.file===key+'.'+extension&&Number.isSafeInteger(entry.size)&&entry.size>=44&&/^[a-f0-9]{64}$/.test(entry.sha256)?entry:null;
}
export function packEntry(manifest,key,extension='wav'){
 const entry=validClip(manifest?.entries?.[key],key,extension);
 if(!entry)return null;
 const {mobile,...original}=entry;
 return extension==='wav'&&validClip(mobile,key,'mp3')&&mobile.size<original.size?{...original,mobile}:original;
}
export const packClips=entry=>entry.mobile?[entry.mobile,entry]:[entry];
const extensionOf=file=>file.split('.').at(-1);
const mimeOf=extension=>extension==='mp3'?'audio/mpeg':'audio/wav';

function audioFormatMatches(body,extension){
 if(body.byteLength<44||body.byteLength>MAX_AUDIO_BYTES)return false;
 const bytes=new Uint8Array(body),header=new TextDecoder().decode(bytes.subarray(0,12));
 if(extension==='mp3')return header.startsWith('ID3')||(bytes[0]===255&&(bytes[1]&224)===224);
 return header.startsWith('RIFF')&&header.slice(8)==='WAVE';
}

async function cachedAudio(cache,address,extension,entry){
 const saved=await cache?.match(address);
 if(!saved)return null;
 const bytes=await saved.arrayBuffer();
 const digest=entry?.sha256??saved.headers.get('X-Audio-SHA256');
 if((!entry||bytes.byteLength===entry.size)&&await sha256(bytes)===digest){
  return new Blob([bytes],{type:mimeOf(extension)});
 }
 await cache.delete(address);
 return null;
}

async function cacheAudio(cache,address,body,digest,extension,saveOffline){
 const mime=mimeOf(extension);
 try{await cache?.put(address,new Response(body,{headers:{'Content-Type':mime,'Content-Length':String(body.byteLength),'X-Audio-SHA256':digest}}));}
 catch{if(saveOffline)throw new Error('本机空间不足，旁白保存中断。');}
 return new Blob([body],{type:mime});
}
function validVoiceConfig(config,pack){
 const validModel=pack==='story-pack'
  ?config?.model==='hexgrad/Kokoro-82M-v1.1-zh'
  :typeof config?.model==='string'&&config.model.endsWith('/Qwen3-TTS-12Hz-1.7B-CustomVoice-8bit');
 return Boolean(validModel&&config.revision&&config.voices?.zh&&config.voices?.en&&config.instructions?.zh&&config.instructions?.en);
}

export class StoryNarrator {
 constructor({pack='qwen-pack',fetchConfig}={}){
  this.pack=pack;
  this.profile=profiles[pack];
  this.configPath=fetchConfig??this.profile.config;
  this.config=null;
  this.manifest=null;
 }

 audioURL(file){return new URL(this.profile.path+file,location.href).href;}

 packFiles(key){
  return this.pack==='qwen-pack'?[key+'.mp3',key+'.wav']:[key+'.mp3'];
 }

 async readConfiguration(signal){
  const {body}=await request(this.configPath,{},signal,{timeout:10000,asset:true,label:this.profile.label});
  const config=parseJSON(body);
  const validNarration=this.pack!=='qwen-pack'||['zh','en'].every(language=>isVivianNarration(config,language));
  if(!validVoiceConfig(config,this.pack)||!validNarration){
   throw new Error('旁白模型配置不完整。');
  }
  return config;
 }
 async configure(signal){
  if(!this.config){
   const config=await this.readConfiguration(signal);
   this.config??=config;
  }
  return this.config;
 }

 async cachedConfigurations(){
  const found=this.config?[this.config]:[];
  if(!window.caches)return found;
  const seen=new Set(found.map(config=>JSON.stringify(config)));
  const path=new URL(this.configPath,location.href).pathname;
  const cacheNames=(await caches.keys()).filter(name=>name===VOICE_CONFIG_HISTORY||/^story-island-app-v\d+$/.test(name));
  for(const name of cacheNames.reverse()){
   const cache=await caches.open(name);
   for(const request of (await cache.keys()).reverse()){
    if(new URL(request.url).pathname!==path)continue;
    const config=await cache.match(request).then(response=>response?.json()).catch(()=>null);
    if(!validVoiceConfig(config,this.pack))continue;
    const key=JSON.stringify(config);
    if(!seen.has(key)){found.push(config);seen.add(key);}
   }
  }
  return found;
 }

 async check({provider,url,token='',signal}={}){
  if(provider==='qwen-service'){
   if(!token.trim())throw new Error('请在共读设置填写模型服务访问口令；口令仅留在当前页面内存。');
   const config=await this.configure(signal);
   const {body}=await request(new URL('health',serviceURL(url)).href,{headers:{Authorization:'Bearer '+token}},signal,{timeout:12000});
   const health=parseJSON(body);
   if(health.model!==config.model||health.revision!==config.revision||health.status!=='ready'){
    throw new Error('服务尚未就绪，或运行的不是指定的 Qwen MLX 8-bit 模型版本。');
   }
   return {status:'ready',message:'已连接 Qwen3-TTS 1.7B CustomVoice（MLX 8-bit）。'};
  }
  const [config,{body}]=await Promise.all([
   this.readConfiguration(signal),
   request(this.profile.path+'manifest.json',{},signal,{timeout:10000,asset:true,label:this.profile.label})
  ]);
  const manifest=parseJSON(body);
  if(manifest?.schema!==1||manifest.model!==config.model||manifest.revision!==config.revision||!manifest.entries||typeof manifest.entries!=='object'||Array.isArray(manifest.entries)){
   throw new Error('故事语音包与当前旁白模型版本不匹配。');
  }
  if(manifest.status!=='ready'||!Object.keys(manifest.entries).length)throw new Error(this.profile.label+'尚未发布。');
  this.config=config;
  this.manifest=manifest;
  return {status:'ready',message:this.profile.label+'已准备 '+Object.keys(manifest.entries).length+' 段声音。'};
 }

 async hasOfflinePack(entries){
  try{
   const cache=await caches.open(this.profile.cache);
   for(const entry of entries){
    let found=false;
    for(const clip of packClips(entry)){
     const saved=await cache.match(this.audioURL(clip.file));
     if(!saved)continue;
     if(saved.headers.get('X-Audio-SHA256')===clip.sha256){found=true;break;}
     // Older application caches stored raw responses without the hash header.
     const bytes=await saved.arrayBuffer();
     if(bytes.byteLength===clip.size&&await sha256(bytes)===clip.sha256){found=true;break;}
    }
    if(!found)return false;
   }
   return entries.length>0;
  }catch{return false;}
 }

 async cachedPackEntry(key){
  if(!window.caches||!await caches.has(this.profile.cache))return null;
  const cache=await caches.open(this.profile.cache);
  for(const file of this.packFiles(key)){
   const saved=await cache.match(this.audioURL(file));
   const digest=saved?.headers.get('X-Audio-SHA256');
   if(!digest||!/^[a-f0-9]{64}$/.test(digest))continue;
   const body=await saved.arrayBuffer();
   if(audioFormatMatches(body,extensionOf(file))&&await sha256(body)===digest)return {file,size:body.byteLength,sha256:digest};
  }
  return null;
 }

 async audio(text,language,{provider,url,token='',signal,saveOffline=false,packClip=null,connect}={}){
  ensureActive(signal);
  const {cache:cacheName,extension,label}=this.profile;
  const fromPack=provider!=='qwen-service';
  let cache;
  try{if('caches' in window)cache=await caches.open(cacheName);}catch{}
  if(saveOffline&&!cache)throw new Error('无法使用本机音频存储。');
  if(fromPack){
   let entry=packClip;
   if(!entry){
    if(!this.manifest)await this.check({signal});
    entry=packEntry(this.manifest,await audioKey(this.config,text,language),extension);
   }
   if(!entry)throw new Error('这段故事还没有旁白。');
   const clips=packClips(entry);
   for(const clip of clips){
    const saved=await cachedAudio(cache,this.audioURL(clip.file),extensionOf(clip.file),clip);
    ensureActive(signal);
    if(saved)return saved;
   }
   for(const clip of clips){
    const address=this.audioURL(clip.file),format=extensionOf(clip.file);
    let body;
    try{
     ({body}=await request(address,{},signal,{timeout:20000,asset:true,label}));
     if(body.byteLength!==clip.size)throw new Error('音频下载不完整，请稍后重试。');
     if(!audioFormatMatches(body,format))throw new Error('旁白音频格式不正确。');
     if(await sha256(body)!==clip.sha256)throw new Error('音频校验失败，请稍后重试。');
    }catch(error){
     ensureActive(signal);
     if(clip===entry||!navigator.onLine)throw error;
     continue;
    }
    const audio=await cacheAudio(cache,address,body,clip.sha256,format,saveOffline);
    ensureActive(signal);
    return audio;
   }
  }
  const config=await this.configure(signal);
  const address=this.audioURL(await audioKey(config,text,language)+'.'+extension);
  const saved=await cachedAudio(cache,address,extension);
  ensureActive(signal);
  if(saved)return saved;
  if(!url||!token.trim())throw new Error('这段旁白尚未生成。请在「共读设置」连接 Qwen 服务并填写口令。');
  if(!navigator.onLine&&new URL(url).protocol==='https:')throw new Error('请联网后生成尚未保存的旁白。');
  if(connect)await connect();
  const {r,body}=await request(new URL('v1/audio/speech',serviceURL(url)).href,{
   method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
   body:JSON.stringify({model:config.model,revision:config.revision,input:text.trim(),language,voice:config.voices[language],instruct:config.instructions[language]})
  },signal);
  if(!r.headers.get('Content-Type')?.startsWith('audio/wav'))throw new Error('Qwen 服务没有返回 WAV 音频。');
  if(!audioFormatMatches(body,extension))throw new Error('旁白音频格式不正确。');
  const digest=await sha256(body);
  ensureActive(signal);
  const audio=await cacheAudio(cache,address,body,digest,extension,saveOffline);
  ensureActive(signal);
  return audio;
 }

 setRate(speed=1){
  const rate=Math.max(0.75,Math.min(1.5,Number(speed)||1));
  if(this.activeSource?.playbackRate)this.activeSource.playbackRate.value=rate;
 }

 async play(blob,context,signal,speed=1){
  ensureActive(signal);
  const buffer=await deadline(blob.arrayBuffer().then(bytes=>context.decodeAudioData(bytes)),8000,'旁白解码超时。').catch(error=>{
   ensureActive(signal);
   throw new Error('设备未能解码这段旁白，可重试。',{cause:error});
  });
  ensureActive(signal);
  return new Promise((resolve,reject)=>{
   const source=context.createBufferSource();
   source.buffer=buffer;
   const rate=Math.max(0.75,Math.min(1.5,Number(speed)||1));
   if(source.playbackRate)source.playbackRate.value=rate;
   source.connect(context.destination);
   this.activeSource=source;
   let done=false,timer;
   const finish=error=>{
    if(done)return;
    done=true;
    clearTimeout(timer);
    if(this.activeSource===source)this.activeSource=null;
    signal?.removeEventListener('abort',abort);
    source.onended=null;
    source.disconnect();
    error?reject(error):resolve();
   };
   const abort=()=>{source.onended=null;try{source.stop();}catch{}finish(abortError());};
   source.onended=()=>finish();
   signal?.addEventListener('abort',abort,{once:true});
   if(signal?.aborted){abort();return;}
   try{
    source.start();
    timer=setTimeout(()=>{
     source.onended=null;
     try{source.stop();}catch{}
     finish(new Error('段落播放超时。'));
    },(buffer.duration/Math.max(0.5,source.playbackRate?.value||1)+8)*1000);
   }catch(error){finish(error);}
  });
 }
}

export {StoryNarrator as QwenNarrator};
