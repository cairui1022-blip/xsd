export const MODEL_CACHE='story-island-model-v2';
export const MODEL_REVISION='vosk-cn-0.22-browser-v2';
const digest=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),n=>n.toString(16).padStart(2,'0')).join('');
const modelURL=name=>new URL('./models/'+name,location.href).href;
export const deadline=(promise,ms,message)=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error(message)),ms);promise.then(v=>{clearTimeout(timer);resolve(v);},e=>{clearTimeout(timer);reject(e);});});
export class OfflineSpeech {
 constructor(){this.model=null;this.loading=null;this.listening=false;this.lastError='';this.phase='idle';this.progressListeners=new Set();this.loadingProgress=null;}
 report(fn,percent,stage,message,extra={}){this.phase=stage;fn(percent,{stage,message,...extra});}
 async manifest(){
  const url=modelURL('manifest.json');
  const cached=await (await caches.open(MODEL_CACHE)).match(url);
  let m=await cached?.json().catch(()=>null);
  if(m?.id!==MODEL_REVISION){
   const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),12000);
   try{
    const response=await fetch(url,{cache:'no-store',signal:abort.signal});
    if(response.ok)m=await response.json();
   }catch{}finally{clearTimeout(timer);}
  }
  if(!m)throw new Error('无法读取中文模型信息，请联网后重试。');
  if(m.id!==MODEL_REVISION||!Array.isArray(m.files)||!m.files.length||m.files.some(f=>!/^cn-0\.22-v2-\d+\.bin$/.test(f.name)||!Number.isSafeInteger(f.size)||f.size<=0||!/^([a-f0-9]{64})$/.test(f.sha256))||m.files.reduce((s,f)=>s+f.size,0)!==m.size)throw new Error('语音模型版本不匹配，请刷新页面获取修正版。');
  return m;
 }
 async fetchChunk(file,onBytes){
  const abort=new AbortController(),total=setTimeout(()=>abort.abort(),120000);
  let stall;
  const arm=()=>{clearTimeout(stall);stall=setTimeout(()=>abort.abort(),12000);};
  arm();
  try{
   const response=await fetch(modelURL(file.name),{signal:abort.signal,cache:'no-store'});
   if(response.status===404||response.status===410){
    throw Object.assign(new Error('模型文件缺失，请在共读设置导入本地模型。'),{code:'model_missing'});
   }
   if(!response.ok)throw new Error(`模型下载失败（HTTP ${response.status}）。`);
   if((response.headers.get('Content-Type')||'').includes('text/html'))throw new Error('模型地址返回了网页，请检查服务或导入本地模型。');
   const reader=response.body?.getReader(),chunks=[];
   let received=0;
   if(reader){
    for(;;){
     const chunk=await reader.read();
     if(chunk.done)break;
     received+=chunk.value.byteLength;
     if(received>file.size){await reader.cancel();throw new Error('模型分块大小异常。');}
     arm();
     chunks.push(chunk.value);
     onBytes(received);
    }
   }else chunks.push(await response.arrayBuffer());
   const data=await new Blob(chunks).arrayBuffer();
   if(data.byteLength!==file.size||await digest(data)!==file.sha256)throw new Error('模型文件校验失败。');
   return data;
  }finally{clearTimeout(stall);clearTimeout(total);}
 }
 async download(onProgress=()=>{}){
  if(!('caches' in window))throw new Error('当前环境不支持本地模型存储，请使用 HTTPS 和新版浏览器。');
  this.report(onProgress,0,'checking','正在检查中文跟读模型…');
  const m=await this.manifest(),cache=await caches.open(MODEL_CACHE);let done=0;
  for(const f of m.files){
   const url=modelURL(f.name);let cached=await cache.match(url);
   if(cached){const b=await cached.arrayBuffer();if(b.byteLength!==f.size||await digest(b)!==f.sha256){await cache.delete(url);cached=null;}}
   if(!cached){let saved=false,last;
    const progress=received=>{
     const percent=Math.floor((done+received)/m.size*100);
     this.report(onProgress,percent,'downloading',`正在下载中文模型 ${percent}%，可先手动点音效`,{loaded:done+received,total:m.size});
    };
    progress(0);
    for(let attempt=0;attempt<2&&!saved;attempt++){
     try{
      if(attempt)this.report(onProgress,Math.floor(done/m.size*100),'downloading','正在重试下载中文模型，已完成的部分会保留。');
      const data=await this.fetchChunk(f,progress);
      await cache.put(url,new Response(data,{headers:{'Content-Type':'application/octet-stream'}}));saved=true;
     }catch(e){
      last=e;
      if(e.code==='model_missing')throw e;
      if(e.name==='QuotaExceededError')throw new Error('本机存储空间不足，请释放空间后再下载语音模型。');
     }
    }
    if(!saved)throw new Error(last?.name==='AbortError'?'模型下载超时；已完成的分块已保留，可点击重试。':last?.message||'模型下载中断，点击重试即可继续。');
   }
   done+=f.size;this.report(onProgress,Math.round(done/m.size*100),'downloading',`模型已保存 ${Math.round(done/m.size*100)}%`,{loaded:done,total:m.size});
  }
  await cache.put(modelURL('manifest.json'),Response.json(m));
  localStorage.setItem('story-island-model-ready','yes');localStorage.setItem('story-island-model-version',MODEL_REVISION);return m;
 }
 async importFile(file,onProgress=()=>{}){
  const m=await this.manifest();this.report(onProgress,0,'verifying','正在校验本地模型包…');
  if(file.size!==m.size||await digest(await file.arrayBuffer())!==m.sha256)throw new Error('请选择提供的 vosk-model-small-cn-0.22-browser.tar.gz 修正版模型包。ZIP 包不能直接导入浏览器。');
  const cache=await caches.open(MODEL_CACHE);let offset=0;
  for(const f of m.files){await cache.put(modelURL(f.name),new Response(file.slice(offset,offset+f.size),{headers:{'Content-Type':'application/octet-stream'}}));offset+=f.size;this.report(onProgress,Math.round(offset/m.size*100),'importing','正在保存本地模型…');}
  await cache.put(modelURL('manifest.json'),Response.json(m));localStorage.setItem('story-island-model-ready','yes');localStorage.setItem('story-island-model-version',MODEL_REVISION);return m;
 }
 async ensureWorker(){
  if(!navigator.serviceWorker)throw new Error('此环境无法启用离线模型，请使用支持 Service Worker 的新版浏览器。');
  await deadline(navigator.serviceWorker.register('./sw.js?v=68',{updateViaCache:'none'}),10000,'离线组件暂未响应，请刷新后重试。');
  await deadline(navigator.serviceWorker.ready,15000,'离线组件初始化超时，请刷新页面后重试。');
  const ping=controller=>new Promise(resolve=>{if(!controller){resolve(false);return;}const channel=new MessageChannel();const timer=setTimeout(()=>{channel.port1.close();resolve(false);},1200);channel.port1.onmessage=e=>{clearTimeout(timer);channel.port1.close();resolve(e.data?.modelVersion===MODEL_REVISION);};controller.postMessage({type:'MODEL_CAPABILITIES'},[channel.port2]);});
  for(let i=0;i<4;i++){if(await ping(navigator.serviceWorker.controller))return;await new Promise(resolve=>{const done=()=>{clearTimeout(t);navigator.serviceWorker.removeEventListener('controllerchange',done);resolve();};const t=setTimeout(done,600);navigator.serviceWorker.addEventListener('controllerchange',done,{once:true});});}
  throw new Error('离线组件尚未更新，请刷新页面后重新准备模型。已下载文件会保留。');
 }
 async load(listener=()=>{}){
  if(!this.loading&&this.model?.ready)return this.model;
  this.progressListeners.add(listener);
  try{
   if(this.loadingProgress)listener(...this.loadingProgress);
   this.loading??=this.prepareModel((...progress)=>{
    this.loadingProgress=progress;
    for(const notify of this.progressListeners)notify(...progress);
   }).finally(()=>{this.loading=null;this.loadingProgress=null;});
   return await this.loading;
  }finally{this.progressListeners.delete(listener);}
 }
 async prepareModel(onProgress){
  try{
   this.lastError='';const m=await this.download(onProgress);
   this.report(onProgress,100,'preparing','正在准备离线组件…');await this.ensureWorker();
   if(!window.Vosk){
    const script=document.createElement('script');
    script.src='./vendor/vosk.js';
    try{
     await deadline(new Promise((resolve,reject)=>{
      script.onload=resolve;
      script.onerror=()=>reject(new Error('语音引擎加载失败，请重试。'));
      document.head.append(script);
     }),20000,'语音引擎下载超时，请重试。');
    }finally{script.remove();}
   }
   // The stable, versioned URL lets Vosk reuse its extracted model. The Service
   // Worker streams verified local chunks; no 42 MB Blob URL is created per run.
   const url=new URL('./models/mandarin-v2.tar.gz',location.href);url.searchParams.set('sha',m.sha256);
   this.report(onProgress,100,'initializing','模型已下载，正在解压并初始化…');
   await deadline(new Promise((resolve,reject)=>{
    try{this.model=new window.Vosk.Model(url.href,-1);}catch(e){reject(new Error('无法启动本地语音引擎：'+e.message));return;}
    this.model.on('load',e=>e.result?resolve():reject(new Error('中文模型无法读取，请点击「修复并重新下载」。')));
    this.model.on('error',e=>reject(new Error('本地模型初始化失败：'+(e.error||'模型文件无法读取，请重新下载修正版。'))));
    this.model.worker?.addEventListener('error',()=>reject(new Error('语音工作线程无法启动，请在普通 Chrome/Safari 浏览器中打开应用。')),{once:true});
   }),60000,'模型初始化超时。可在共读设置修复后重试。');
   this.report(onProgress,100,'ready','中文离线模型已就绪');return this.model;
  }catch(e){this.lastError=e.message;this.phase='error';this.disposeModel();throw e;}
 }
 disposeModel(){this.stop();if(this.model){try{this.model.terminate();}catch{}this.model.worker?.terminate();}this.model=null;}
 async reset(){if(this.loading)throw new Error('模型正在准备，请等待结束后再修复。');this.disposeModel();await caches.delete(MODEL_CACHE);await caches.delete('story-island-model-v1');localStorage.removeItem('story-island-model-ready');localStorage.removeItem('story-island-model-version');this.lastError='';this.phase='idle';}
 async primeAudio(){
  // Resume in the original tap handler, before a potentially long model download.
  // iOS can otherwise leave a newly created audio context suspended.
  if(!this.context||this.context.state==='closed'){
   const Context=window.AudioContext||window.webkitAudioContext||(typeof AudioContext!=='undefined'?AudioContext:null);
   if(!Context)throw new Error('此浏览器不支持语音采集，请使用 Safari 或 Chrome。');
   try{this.context=new Context({sampleRate:16000});}catch{this.context=new Context();}
  }
  const context=this.context;
  await context.resume();
  return context;
 }
 async start(stream,onText){
  if(!this.model?.ready)throw new Error('请先下载并准备语音模型。');
  const context=await this.primeAudio();
  if(context!==this.context||context.state==='closed')return false;
  this.recognizer=new this.model.KaldiRecognizer(context.sampleRate);this.recognizer.setWords(true);
  this.recognizer.on('partialresult',m=>{if(this.listening&&m.result.partial)onText(m.result.partial,false);});
  this.recognizer.on('result',m=>{if(this.listening&&m.result.text)onText(m.result.text,true);});
  this.source=context.createMediaStreamSource(stream);this.processor=context.createScriptProcessor(2048,1,1);this.mute=context.createGain();this.mute.gain.value=0;
  this.processor.onaudioprocess=e=>{if(this.listening)this.recognizer.acceptWaveform(e.inputBuffer);};this.source.connect(this.processor);this.processor.connect(this.mute);this.mute.connect(context.destination);this.listening=true;
  return true;
 }
 stop(){
  this.listening=false;
  this.source?.disconnect();
  this.processor?.disconnect();
  if(this.processor)this.processor.onaudioprocess=null;
  this.mute?.disconnect();
  this.recognizer?.remove();
  const context=this.context;
  this.source=this.processor=this.mute=this.recognizer=this.context=null;
  if(context&&context.state!=='closed')void context.close().catch(()=>{});
 }
}
