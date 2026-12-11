const CACHE='story-island-app-v64';
const MODEL_CACHE='story-island-model-v2',MODEL_REVISION='vosk-cn-0.22-browser-v2';
const TTS_CACHE='story-island-qwen-audio-v1';
const STORY_AUDIO_CACHE='story-island-narration-v1';
const VOICE_CONFIG_HISTORY='story-island-voice-config-history-v1';
const voiceConfigPaths=['qwen-config.json','story-voice-config.json'];
const SHELL=['./account-identity.js','./vendor/libphonenumber-min.js','./icons/brand-mark.png','./icons/icon-maskable.png','./covers/theme-bedtime-4.webp','./covers/theme-growth-4.webp','./covers/theme-nature-4.webp','./covers/theme-adventure-4.webp','./covers/theme-history-4.webp','./covers/theme-science-4.webp','./covers/theme-culture-4.webp','./covers/theme-philosophy-1.webp','./covers/theme-philosophy-2.webp','./covers/theme-philosophy-3.webp','./covers/theme-science-5.webp','./covers/theme-history-5.webp','./covers/theme-bedtime-5.webp','./covers/theme-growth-5.webp','./covers/theme-nature-5.webp','./covers/theme-adventure-5.webp','./covers/theme-culture-5.webp','./covers/theme-history-6.webp','./covers/theme-science-6.webp','./covers/theme-philosophy-4.webp','./covers/theme-philosophy-5.webp','./covers/theme-bedtime-6.webp','./','./index.html','./style.css','./app.js','./art.js','./data.js','./philosophy-stories.js','./more-stories.js','./tts.js','./continuous-player.js','./qwen-config.json','./audio/qwen/manifest.json','./data-en.js','./extra-stories.js','./locale.js','./local-english.js','./engine.js','./audio.js','./music.js','./speech.js','./storage.js','./mobile.js','./storycraft.js','./creative-store.js','./creative.js','./icons/icon-192.png','./icons/icon-512.png','./icons/apple-touch-icon.png','./manifest.webmanifest','./asset-manifest.json','./models/manifest.json','./covers/seed.webp','./covers/paper.webp','./covers/hello-world.webp','./covers/moon-science.webp','./cloud.css','./cloud-ui.js','./family-cloud.js','./banners/fox.webp','./covers/fox.webp','./covers/moon.webp','./covers/whale.webp','./covers/hedgehog.webp','./covers/cloud.webp','./covers/bear.webp','./covers/pocket.webp','./covers/silk-road.webp','./theme-covers.js','./covers/theme-adventure-1.webp','./covers/theme-adventure-2.webp','./covers/theme-adventure-3.webp','./covers/theme-bedtime-1.webp','./covers/theme-bedtime-2.webp','./covers/theme-bedtime-3.webp','./covers/theme-culture-1.webp','./covers/theme-culture-2.webp','./covers/theme-culture-3.webp','./covers/theme-growth-1.webp','./covers/theme-growth-2.webp','./covers/theme-growth-3.webp','./covers/theme-history-1.webp','./covers/theme-history-2.webp','./covers/theme-history-3.webp','./covers/theme-nature-1.webp','./covers/theme-nature-2.webp','./covers/theme-nature-3.webp','./covers/theme-science-1.webp','./covers/theme-science-2.webp','./covers/theme-science-3.webp'];
const scope=new URL(self.registration.scope);
const shellPaths=new Set(SHELL.map(file=>new URL(file,scope).pathname));
const liveMetadata=new Set([...voiceConfigPaths,'audio/qwen/manifest.json','audio/stories/manifest.json','models/manifest.json']
 .map(file=>new URL(file,scope).pathname));
function durableCacheName(url){
 if(url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname))return null;
 const path=url.pathname.slice(scope.pathname.length);
 if(path==='vendor/vosk.js')return MODEL_CACHE;
 if(/^audio\/qwen\/[a-f0-9]{64}\.(?:wav|mp3)$/.test(path))return TTS_CACHE;
 if(/^audio\/stories\/[a-f0-9]{64}\.mp3$/.test(path))return STORY_AUDIO_CACHE;
 return null;
}
function isVoiceConfig(request){
 const url=new URL(request.url);
 return voiceConfigPaths.some(path=>url.href===new URL(path,self.registration.scope).href);
}
async function preserveVoiceConfig(cache,request,replacement){
 const previous=await cache.match(request);
 if(!previous?.ok)return;
 const text=await previous.clone().text();
 if(replacement&&text===await replacement.clone().text())return;
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
 const revision=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
 const address=new URL(request.url);
 address.searchParams.set('offline-voice-config',revision);
 await (await caches.open(VOICE_CONFIG_HISTORY)).put(address.href,previous);
}
async function migrateShellCache(name){
 const oldCache=await caches.open(name);
 const current=await caches.open(CACHE);
 for(const request of await oldCache.keys()){
  if(isVoiceConfig(request))await preserveVoiceConfig(oldCache,request,await current.match(request));
  const destination=durableCacheName(new URL(request.url));
  if(!destination)continue;
  const cache=await caches.open(destination);
  if(!await cache.match(request)){
   const response=await oldCache.match(request);
   if(response?.ok)await cache.put(request,response);
  }
  await oldCache.delete(request);
 }
 await caches.delete(name);
}
self.addEventListener('install',event=>{
 const resources=SHELL.map(file=>new Request(new URL(file,scope),{cache:'reload'}));
 event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(resources)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 const version=Number(CACHE.match(/v(\d+)$/)[1]);
 for(const name of await caches.keys()){
  const match=name.match(/^story-island-app-v(\d+)$/);
  if(!match||Number(match[1])>=version)continue;
  // Keep any legacy downloads in place if storage prevents migration.
  try{await migrateShellCache(name);}catch{}
 }
 await self.clients.claim();
})()));
function missingOfflineResource(){
 return new Response('离线资源尚未保存，请联网打开一次后重试。',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}});
}
async function currentAppResponse(request){
 return await caches.match(request,{cacheName:CACHE})||missingOfflineResource();
}
async function versionedShellResponse(request,url){
 const address=new URL(url.pathname,url.origin).href;
 const cached=await caches.match(address,{cacheName:CACHE});
 return cached??fetch(request).catch(missingOfflineResource);
}
self.addEventListener('message',event=>{if(event.data?.type==='MODEL_CAPABILITIES')event.ports[0]?.postMessage({modelVersion:MODEL_REVISION});});
async function localModelResponse(request){
 const cache=await caches.open(MODEL_CACHE),base=new URL('./models/',self.registration.scope),saved=await cache.match(new URL('manifest.json',base).href);
 if(!saved)return new Response('Model has not been downloaded',{status:503});
 const m=await saved.json();if(m.id!==MODEL_REVISION||new URL(request.url).searchParams.get('sha')!==m.sha256)return new Response('Model version mismatch',{status:409});
 // Verify presence before starting the response; keep only one chunk in memory
 // while streaming the tar.gz archive into the Vosk WebAssembly filesystem.
 for(const f of m.files)if(!await cache.match(new URL(f.name,base).href))return new Response('Incomplete model; download again',{status:503});
 let index=0,reader=null;
 const stream=new ReadableStream({async pull(controller){try{while(true){if(!reader){if(index>=m.files.length){controller.close();return;}const r=await cache.match(new URL(m.files[index++].name,base).href);if(!r)throw new Error('Model chunk missing');reader=r.body.getReader();}const next=await reader.read();if(next.done){reader=null;continue;}controller.enqueue(next.value);return;}}catch(e){controller.error(e);}},cancel(){return reader?.cancel();}});
 return new Response(stream,{headers:{'Content-Type':'application/gzip','Content-Length':String(m.size),'Cache-Control':'no-store'}});
}
self.addEventListener('fetch',event=>{const url=new URL(event.request.url);if(event.request.method!=='GET'||url.origin!==self.location.origin)return; // Only cache the app's own static files; never cache sign-in/API responses.
 if(url.pathname===new URL('./models/mandarin-v2.tar.gz',self.registration.scope).pathname){event.respondWith(localModelResponse(event.request));return;}
 const durable=durableCacheName(url);
 if(durable===TTS_CACHE||durable===STORY_AUDIO_CACHE){
  event.respondWith(fetch(event.request).catch(async()=>await caches.match(event.request)||currentAppResponse(event.request)));
  return;
 }
 if(durable===MODEL_CACHE){
  event.respondWith(fetch(event.request).then(response=>{
   if(response.ok&&!response.redirected){
    const copy=response.clone();
    event.waitUntil(caches.open(MODEL_CACHE).then(cache=>cache.put(event.request,copy)).catch(()=>{}));
   }
   return response;
  }).catch(async()=>await caches.match(event.request)||currentAppResponse(event.request)));
  return;
 }
 if(!shellPaths.has(url.pathname))return;
 // Serve one installed release together, even when the host is partly unavailable.
 if(!liveMetadata.has(url.pathname)){
  event.respondWith(versionedShellResponse(event.request,url));
  return;
 }
 event.respondWith(fetch(event.request).then(r=>{
  if(r.ok&&!r.redirected){
   const clone=r.clone();
   event.waitUntil(caches.open(CACHE).then(async cache=>{
    if(isVoiceConfig(event.request))await preserveVoiceConfig(cache,event.request,clone);
    await cache.put(event.request,clone);
   }).catch(()=>{}));
  }
  return r;
 }).catch(()=>currentAppResponse(event.request)));
});
